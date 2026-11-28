/* ============================================================
   analysis.js — COT Analysis Engine
   Pure logic: no DOM access, no HTML generation.
   Depends on: utils.js (must be loaded first).
   ============================================================ */

'use strict';

/* ── Engine configuration ── */
const COT_CFG = {
  neutralZ:         0.35,
  mildZ:            0.85,
  strongZ:          1.35,
  neutralScoreBand: 1,
  fixedMaxScore:    10,
  cotExtremeLow:    20,
  cotExtremeHigh:   80,
  velocityWarnPct:  50,
};

/* ============================================================
   PUBLIC — analyzeCurrency
   Entry point for a single currency's COT data.
   Returns a result object consumed by render.js and dashboard.js.
   ============================================================ */

function analyzeCurrency(currency, weeks, historicalRange = {}) {
  const filled = weeks.filter(
    (w) => w.date || w.nc_long || w.nc_short || w.c_long || w.c_short
  );

  if (filled.length < 2) {
    return {
      currency,
      valid: false,
      message: `Please fill in at least 2 weeks of COT data for ${currency}.`,
    };
  }

  /* Compute net positions */
  weeks.forEach((w) => {
    w.nc_net = w.nc_long - w.nc_short;
    w.c_net  = w.c_long  - w.c_short;
  });

  /* Week-over-week transitions */
  const transitions = [];
  for (let i = 1; i < filled.length; i++) {
    const prev = filled[i - 1];
    const curr = filled[i];
    transitions.push({
      prev,
      curr,
      nc_delta:       curr.nc_net   - prev.nc_net,
      nc_long_delta:  curr.nc_long  - prev.nc_long,
      nc_short_delta: curr.nc_short - prev.nc_short,
      c_delta:        curr.c_net    - prev.c_net,
    });
  }

  const latest = transitions[transitions.length - 1];

  const series = {
    ncNet:        filled.map((w) => w.nc_net),
    ncDelta:      transitions.map((t) => t.nc_delta),
    ncLongDelta:  transitions.map((t) => t.nc_long_delta),
    ncShortDelta: transitions.map((t) => t.nc_short_delta),
    cDelta:       transitions.map((t) => t.c_delta),
  };

  /* Z-score signals */
  const signals = [
    _buildSignal(zScore(latest.curr.nc_net, series.ncNet), latest.curr.nc_net, 'NC position'),
    _buildSignal(zScore(latest.nc_delta, series.ncDelta), latest.nc_delta, 'NC momentum'),
    _buildSignal(zScore(latest.nc_long_delta, series.ncLongDelta), latest.nc_long_delta, 'NC longs'),
    _buildSignal(zScore(-latest.nc_short_delta, series.ncShortDelta.map((x) => -x)), latest.nc_short_delta, 'NC shorts', true),
    _buildSignal(zScore(latest.c_delta, series.cDelta), latest.c_delta, 'Commercials'),
  ];

  /* COT Index */
  const currentNcNet = latest.curr.nc_net;
  const { hi26, lo26, hi52, lo52 } = historicalRange;

  const cotIdx26 = hi26 !== null && lo26 !== null ? _calcCotIndex(currentNcNet, lo26, hi26) : null;
  const cotIdx52 = hi52 !== null && lo52 !== null ? _calcCotIndex(currentNcNet, lo52, hi52) : null;
  const zone26   = cotIdx26 !== null ? _getCotZone(cotIdx26) : null;
  const zone52   = cotIdx52 !== null ? _getCotZone(cotIdx52) : null;

  const cotIndex = _buildCotIndexResult(cotIdx26, zone26, cotIdx52, zone52);

  /* Composite score */
  const totalScore = signals.reduce((sum, s) => sum + s.score, 0);
  const maxScore   = COT_CFG.fixedMaxScore;
  const zBias      = biasFromScore(totalScore, COT_CFG.neutralScoreBand);
  const bullPct    = scoreToPct(totalScore, maxScore);

  /* NC velocity */
  const ncVelocity = _detectNcVelocity(filled);

  /* Conviction assessment (reconciles z-score + COT Index) */
  const conviction = _buildConvictionAssessment(zBias, cotIndex, ncVelocity);

  const bias     = conviction.effectiveBias;
  const strength = getStrength(totalScore);

  const ncPct =
    latest.prev.nc_net !== 0
      ? Math.abs((latest.nc_delta / latest.prev.nc_net) * 100).toFixed(1)
      : '—';

  const reasonText =
    bias === 'bull'
      ? 'Non-commercial positioning is improving relative to its recent profile — reducing bearish exposure rather than simply sitting above zero.'
      : bias === 'bear'
      ? 'Non-commercial positioning is deteriorating relative to its recent profile — building bearish exposure with measurable momentum.'
      : 'The latest COT picture is mixed. Positioning is not stretched enough relative to its recent history to justify a strong directional call.';

  return {
    currency,
    valid: true,
    weeks,
    filledWeeks: filled,
    prev: latest.prev,
    curr: latest.curr,
    nc_chg_long:  latest.nc_long_delta,
    nc_chg_short: latest.nc_short_delta,
    nc_chg_net:   latest.nc_delta,
    c_chg_net:    latest.c_delta,
    totalScore,
    maxScore,
    zBias,
    bias,
    strength,
    bullPct,
    bearPct: 100 - bullPct,
    ncPct,
    signals,
    reasonText,
    cotIndex,
    ncVelocity,
    conviction,
  };
}

/* ============================================================
   PUBLIC — compareCurrencies
   Produces a pair-level result from two currency results.
   ============================================================ */

function compareCurrencies(baseResult, quoteResult) {
  const pairScore = baseResult.totalScore - quoteResult.totalScore;
  const pairMax   = Math.max(1, baseResult.maxScore + quoteResult.maxScore);
  const zBias     = biasFromScore(pairScore, COT_CFG.neutralScoreBand);

  /* COT Index pair-level reconciliation */
  const bIdx = baseResult.cotIndex;
  const qIdx = quoteResult.cotIndex;

  let cotPairSignal   = 'neutral';
  let cotPairConflict = false;

  if (bIdx.hasData && qIdx.hasData) {
    const baseExtBull  = bIdx.overallSignal === 'bull';
    const quoteExtBear = qIdx.overallSignal === 'bear';
    const baseExtBear  = bIdx.overallSignal === 'bear';
    const quoteExtBull = qIdx.overallSignal === 'bull';

    if      (baseExtBull  && quoteExtBear)  cotPairSignal = 'bull';
    else if (baseExtBear  && quoteExtBull)  cotPairSignal = 'bear';
    else if (baseExtBull  || quoteExtBear)  cotPairSignal = 'bull';
    else if (baseExtBear  || quoteExtBull)  cotPairSignal = 'bear';

    cotPairConflict =
      cotPairSignal !== 'neutral' &&
      zBias !== 'neutral' &&
      cotPairSignal !== zBias;
  }

  const effectivePairBias = cotPairConflict ? 'neutral' : zBias;
  const bias = effectivePairBias;

  let title, reason;

  if (bias === 'bull') {
    title  = `${baseResult.currency}/${quoteResult.currency} Bullish`;
    reason = `${baseResult.currency} is demonstrating relative strength against ${quoteResult.currency}, supporting a bullish pair bias.`;
  } else if (bias === 'bear') {
    title  = `${baseResult.currency}/${quoteResult.currency} Bearish`;
    reason = `${baseResult.currency} is showing relative weakness against ${quoteResult.currency}, supporting a bearish pair bias.`;
  } else {
    title  = `${baseResult.currency}/${quoteResult.currency} Contested`;
    reason = cotPairConflict
      ? 'Z-score pair momentum and COT Index structural positioning are pointing in opposite directions — a contested environment with no clean directional edge.'
      : 'Both currencies are too close to neutral to justify a strong directional edge.';
  }

  return {
    valid: true,
    bias,
    zBias,
    title,
    reason,
    pairScore,
    pairMax,
    pairPct: scoreToPct(pairScore, pairMax),
    cotPairSignal,
    cotPairConflict,
  };
}

/* ============================================================
   PRIVATE — Signal builder
   ============================================================ */

const _SIGNAL_NOTES = {
  'NC position': {
    bull: 'Net positioning is improving vs. recent profile — speculative shorts being reduced.',
    bear: 'Net positioning is deteriorating vs. recent profile — speculative shorts growing.',
  },
  'NC momentum': {
    bull: 'Week-over-week improvement is accelerating — bullish trend building.',
    bear: 'Week-over-week move is slowing or reversing — momentum is fading.',
  },
  'NC longs': {
    bull: 'Speculative long-side accumulation is increasing — fresh buying entering.',
    bear: 'Long positions are being liquidated — buying conviction is waning.',
  },
  'NC shorts': {
    bull: 'Short covering underway — bears exiting, reducing downside pressure.',
    bear: 'New shorts being added — bearish conviction is growing.',
  },
  'Commercials': {
    bull: 'Commercial hedgers increasing net exposure — smart-money bias turning positive.',
    bear: 'Commercial hedgers reducing net exposure — smart-money bias turning cautious.',
  },
};

function _buildSignal(z, raw, label, invert = false) {
  const effectiveZ = invert ? -z : z;

  if (Math.abs(effectiveZ) < COT_CFG.neutralZ) {
    return {
      score: 0,
      type: 'neutral',
      desc: `${label}: Neutral`,
      rawValue: raw,
      note: 'No meaningful positioning shift relative to the recent profile.',
    };
  }

  const isBull   = effectiveZ > 0;
  const strength = Math.abs(effectiveZ) >= COT_CFG.strongZ ? 'Strong'
                 : Math.abs(effectiveZ) >= COT_CFG.mildZ   ? 'Moderate'
                 : 'Mild';
  const score    = Math.abs(effectiveZ) >= COT_CFG.mildZ ? 2 : 1;
  const dir      = isBull ? 'bull' : 'bear';

  return {
    score:    isBull ? score : -score,
    type:     dir,
    desc:     `${label}: ${isBull ? 'Bullish' : 'Bearish'} — ${strength} (${formatSigned(raw)})`,
    rawValue: raw,
    note:     _SIGNAL_NOTES[label]?.[dir] ?? '',
  };
}

/* ============================================================
   PRIVATE — NC velocity detector
   ============================================================ */

function _detectNcVelocity(filledWeeks) {
  if (filledWeeks.length < 2) return { rapid: false };

  const latest = filledWeeks[filledWeeks.length - 1];
  const prev   = filledWeeks[filledWeeks.length - 2];

  if (!prev.nc_net || prev.nc_net === 0) return { rapid: false };

  const delta     = latest.nc_net - prev.nc_net;
  const changePct = Math.abs(delta / Math.abs(prev.nc_net)) * 100;
  const direction = delta < 0 ? 'unwind' : 'accumulation';

  return {
    rapid:     changePct >= COT_CFG.velocityWarnPct,
    extreme:   changePct >= 75,
    changePct: changePct.toFixed(1),
    direction,
    delta,
    from: prev.nc_net,
    to:   latest.nc_net,
  };
}

/* ============================================================
   PRIVATE — COT Index helpers
   ============================================================ */

function _calcCotIndex(current, min, max) {
  if (max === min) return null;
  return Math.round(clamp(((current - min) / (max - min)) * 100, 0, 100));
}

function _getCotZone(index) {
  if (index <= COT_CFG.cotExtremeLow)  return { label: 'Extreme Short', signal: 'bull' };
  if (index >= COT_CFG.cotExtremeHigh) return { label: 'Extreme Long',  signal: 'bear' };
  return { label: 'Trend Zone', signal: 'neutral' };
}

function _buildCotIndexResult(cotIdx26, zone26, cotIdx52, zone52) {
  const hasData = cotIdx26 !== null || cotIdx52 !== null;

  if (!hasData) {
    return {
      hasData: false,
      cotIdx26: null, zone26: null,
      cotIdx52: null, zone52: null,
      conviction: '—', convictionClass: 'neutral', overallSignal: 'neutral',
    };
  }

  const zones    = [zone26, zone52].filter(Boolean);
  const signals  = zones.map((z) => z.signal);
  const extremes = signals.filter((s) => s !== 'neutral');
  const allAgree = signals.length > 1 && signals.every((s) => s === signals[0]);

  let conviction, convictionClass, overallSignal;

  if (extremes.length === 2 && allAgree) {
    conviction = 'High Conviction'; convictionClass = extremes[0]; overallSignal = extremes[0];
  } else if (extremes.length === 1 && zones.length === 1) {
    conviction = 'Moderate — single window'; convictionClass = extremes[0]; overallSignal = extremes[0];
  } else if (extremes.length === 1 && zones.length === 2) {
    conviction = 'Mixed — windows disagree'; convictionClass = 'neutral'; overallSignal = 'neutral';
  } else {
    conviction = 'Trend continuation'; convictionClass = 'neutral'; overallSignal = 'neutral';
  }

  return { hasData, cotIdx26, zone26, cotIdx52, zone52, conviction, convictionClass, overallSignal };
}

/* ============================================================
   PRIVATE — Conviction assessment engine
   ============================================================ */

function _buildConvictionAssessment(zBias, cotIndex, ncVelocity) {

  /* No COT Index data — z-score only */
  if (!cotIndex.hasData) {
    return {
      tier: 'MODERATE',
      effectiveBias: zBias,
      conflict: false,
      overrideApplied: false,
      cotPriority: false,
      headline: zBias === 'neutral'
        ? '⚪ Mixed — insufficient positioning signal'
        : '🟡 Moderate — COT Index context unavailable',
      detail: 'Historical range data was not provided. The directional lean is based solely on 3-week z-score momentum, which has lower reliability without a historical reference frame. Enter the 26W and 52W NC Net range to unlock full conviction scoring.',
    };
  }

  const cotSignal      = cotIndex.overallSignal;
  const cotConvClass   = cotIndex.convictionClass;
  const highConviction = cotIndex.conviction === 'High Conviction';

  /* Extreme risk: COT extreme opposes z-score */
  const cotOpposesBias =
    (cotConvClass === 'bear' && zBias === 'bull') ||
    (cotConvClass === 'bull' && zBias === 'bear');

  if (cotOpposesBias && highConviction) {
    return {
      tier: 'EXTREME_RISK',
      effectiveBias: 'neutral',
      conflict: true,
      overrideApplied: true,
      cotPriority: true,
      headline: '⛔ Extreme positioning risk — structural signal overrides momentum',
      detail: cotConvClass === 'bear'
        ? 'COT Index flags historically extreme long positioning on both windows — speculators are maximally long, a classic exhausted/crowded-trade structure. Short-term z-score momentum is still bullish, but structural history overrides it. Avoid aggressive longs. This is not an entry environment — it is a risk-management environment. Wait for positioning to unwind meaningfully before re-evaluating the bullish case.'
        : 'COT Index confirms historically extreme short positioning on both windows — a stretched, potentially oversold structure that has historically preceded sharp counter-trend moves. Short-term z-score is still bearish, but the structural extreme takes priority. Avoid pressing new shorts at current levels. Wait for signs of position stabilisation before acting on the bearish momentum.',
    };
  }

  /* Low conviction: COT signal and z-score point opposite ways */
  const signalsConflict =
    cotSignal !== 'neutral' &&
    cotSignal !== zBias &&
    zBias !== 'neutral';

  if (signalsConflict) {
    return {
      tier: 'LOW_CONVICTION',
      effectiveBias: cotSignal,
      conflict: true,
      overrideApplied: true,
      cotPriority: true,
      headline: '⚠️ Conflicted signals — transition phase, low conviction',
      detail: `Short-term z-score momentum (${zBias.toUpperCase()}) and COT Index historical positioning context (${cotSignal.toUpperCase()}) are not aligned. The market is in a transitional phase where short-term and structural forces are pulling in opposite directions. Per the analytical hierarchy, COT Index context takes priority and the effective bias has been adjusted. However, conviction is low — this is not an environment for full position sizing. Wait for the two layers to converge before committing directionally.`,
    };
  }

  /* Extreme risk: COT extreme confirmed and aligned with z-score */
  const cotExtremeAligned =
    (cotConvClass === 'bear' && zBias === 'bear') ||
    (cotConvClass === 'bull' && zBias === 'bull');

  if (cotExtremeAligned && highConviction) {
    return {
      tier: 'EXTREME_RISK',
      effectiveBias: zBias,
      conflict: false,
      overrideApplied: false,
      cotPriority: true,
      headline: cotConvClass === 'bull'
        ? '⛔ Extreme short positioning — high-conviction contrarian setup'
        : '⛔ Extreme long positioning — crowded trade, elevated reversal risk',
      detail: cotConvClass === 'bull'
        ? 'Both the 26W and 52W COT Index confirm historically extreme short positioning, and z-score momentum is aligned with the bullish contrarian case. This is a high-conviction structural signal — speculators are maximally short, a condition historically associated with sharp reversals. Extremes alone do not set timing. Wait for a technical confirmation trigger (price base, bullish reversal candle, key support hold) before entering. Do not chase.'
        : 'Both the 26W and 52W COT Index flag historically extreme long positioning and z-score momentum has turned bearish — a high-conviction dangerous environment for existing longs. The crowded long structure means any negative catalyst can trigger rapid, disorderly unwinding. Reduce long exposure materially. Only consider short positions with strict risk management and clear technical confirmation.',
    };
  }

  /* Moderate: partial signal or COT is in trend zone */
  if (cotSignal === 'neutral' || !highConviction) {
    return {
      tier: 'MODERATE',
      effectiveBias: zBias,
      conflict: false,
      overrideApplied: false,
      cotPriority: false,
      headline: zBias === 'neutral'
        ? '⚪ Mixed — no clear directional edge'
        : '🟡 Moderate — directional lean without extreme confirmation',
      detail: zBias === 'neutral'
        ? 'Z-score signals are balanced and COT Index positioning is in the trend continuation zone. No edge is present currently. Preserve capital and wait for a cleaner signal setup.'
        : `Z-score momentum leans ${zBias.toUpperCase()} and COT Index positioning is in the trend zone — not at a historical extreme. The directional bias is present but lacks the structural confirmation of an extreme reading. Standard risk management applies. Do not oversize.`,
    };
  }

  /* High conviction: everything aligned */
  return {
    tier: 'HIGH_CONVICTION',
    effectiveBias: zBias,
    conflict: false,
    overrideApplied: false,
    cotPriority: true,
    headline: zBias === 'bull'
      ? '🟢 High conviction — bullish alignment across all layers'
      : '🟢 High conviction — bearish alignment across all layers',
    detail: `Z-score momentum and COT Index historical positioning are in full agreement — both layers point ${zBias.toUpperCase()}. This is the highest-quality signal environment the system can produce. The short-term profile and the long-term structural context reinforce the same directional bias. Manage risk normally and look for technical triggers to execute.`,
  };
}