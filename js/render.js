/* ============================================================
   render.js — HTML Generation
   Pure functions: take data objects, return HTML strings.
   No DOM access of its own — callers set innerHTML.
   Depends on: utils.js, analysis.js (for COT_CFG).
   ============================================================ */

'use strict';

/* ============================================================
   CURRENCY RESULT BLOCK
   ============================================================ */

function buildCurrencyResult(result) {
  const verdictClass = result.bias === 'bull' ? 'bull' : result.bias === 'bear' ? 'bear' : 'neutral';
  const verdictText  = result.bias === 'bull' ? '▲ BULLISH' : result.bias === 'bear' ? '▼ BEARISH' : '■ NEUTRAL';
  const verdictIcon  = result.bias === 'bull' ? '🐂' : result.bias === 'bear' ? '🐻' : '⚖️';
  const displayPct   = result.bias === 'bull' ? result.bullPct : result.bias === 'bear' ? result.bearPct : 50;

  const overrideNotice = result.conviction.overrideApplied ? `
    <div class="verdict-override-notice">
      <span>⚠️</span>
      COT Index override — bias adjusted from z-score <strong>${result.zBias.toUpperCase()}</strong>
      to <strong>${result.bias.toUpperCase()}</strong> based on structural positioning hierarchy
    </div>` : '';

  const zscoreNote = result.conviction.overrideApplied ? `
    <div class="zscore-override-note">
      Z-score momentum (3-week): <strong class="${getClass(result.totalScore)}">${result.zBias.toUpperCase()} · ${formatSigned(result.totalScore)} / ±${result.maxScore}</strong>
      → overridden by COT Index structural context
    </div>` : '';

  return `
    <div class="currency-result">

      <!-- VERDICT -->
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">VERDICT</span>
          COT Verdict · ${result.currency}
        </div>
        ${overrideNotice}
        <div class="verdict-banner ${verdictClass}">
          <div class="verdict-left">
            <div class="verdict-tag">COT Verdict · ${result.currency}</div>
            <div class="verdict-text">${verdictText}</div>
            <div class="verdict-currency">Outlook for upcoming trading week</div>
          </div>
          <div class="verdict-reason">
            <p>${result.reasonText}</p>
            ${zscoreNote}
            <div class="score-row" style="margin-top:14px">
              <span class="score-label" style="color:var(--bull)">Bull</span>
              <div class="score-bar-wrap">
                <div class="score-bar-fill ${verdictClass}" data-pct="${displayPct}" style="width:0%"></div>
              </div>
              <span class="score-pct ${result.bias === 'bull' ? 'pos' : result.bias === 'bear' ? 'neg' : ''}">${displayPct}%</span>
              <span class="score-label" style="color:var(--bear)">Bear</span>
            </div>
          </div>
          <div class="verdict-icon">${verdictIcon}</div>
        </div>
      </div>

      <!-- STEP 1 — Net positions -->
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">STEP 1</span>
          Net Position Calculation
          <i class="info" data-tip="Net = Long − Short for each group">?</i>
        </div>
        <div class="table-scroll-wrap">
          <table class="net-table">
            <thead>
              <tr>
                <th>Date</th><th>NC Long</th><th>NC Short</th><th>NC Net</th>
                <th>COM Long</th><th>COM Short</th><th>COM Net</th>
              </tr>
            </thead>
            <tbody>${_renderNetTableRows(result)}</tbody>
          </table>
        </div>
      </div>

      <!-- STEP 2 — WoW formulas -->
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">STEP 2</span>
          Mathematical Breakdown — Week-over-Week
        </div>
        ${_renderFormulaRows(result)}
        <div class="formula-block" style="margin-top:4px">
          <div class="f-line">
            <span class="f-label">NC Net Δ (latest WoW)</span>
            <span class="f-eq">=</span>
            <span class="f-result ${getClass(result.nc_chg_net)}">${formatSigned(result.nc_chg_net)} contracts</span>
            <span style="color:var(--muted);margin-left:8px">(${result.ncPct}% change)</span>
          </div>
          <div class="f-line">
            <span class="f-label">NC Long Δ</span><span class="f-eq">=</span>
            <span class="f-result ${getClass(result.nc_chg_long)}">${formatSigned(result.nc_chg_long)}</span>
          </div>
          <div class="f-line">
            <span class="f-label">NC Short Δ</span><span class="f-eq">=</span>
            <span class="f-result ${getClass(-result.nc_chg_short)}">${formatSigned(result.nc_chg_short)}</span>
          </div>
          <div class="f-line">
            <span class="f-label">Commercial Net Δ</span><span class="f-eq">=</span>
            <span class="f-result ${getClass(result.c_chg_net)}">${formatSigned(result.c_chg_net)} contracts</span>
          </div>
        </div>
      </div>

      <!-- COT INDEX -->
      ${buildCotIndexSection(result.cotIndex, result.currency, result.curr.nc_net)}

      <!-- STEP 3 — Signals -->
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">STEP 3</span>
          Signal Interpretation
          <i class="info" data-tip="Each signal is scored via z-score vs. the recent data profile, not just by its raw value.">?</i>
        </div>
        <div class="signals-grid">${_renderSignalCards(result.signals)}</div>
        <div class="score-row" style="margin-top:20px">
          <span class="score-label">Bearish</span>
          <div class="score-bar-wrap">
            <div class="score-bar-fill ${verdictClass}" data-pct="${displayPct}" style="width:0%"></div>
          </div>
          <span class="score-pct ${result.bias === 'bull' ? 'pos' : result.bias === 'bear' ? 'neg' : ''}">${result.bias.toUpperCase()} ${displayPct}%</span>
          <span class="score-label">Bullish</span>
        </div>
        <div class="trend-chips" style="margin-top:14px">
          ${result.signals.map((s) => `<span class="chip ${s.type === 'bull' ? 'active-bull' : s.type === 'bear' ? 'active-bear' : ''}">${s.type.toUpperCase()}</span>`).join('')}
        </div>
      </div>

      <!-- STEP 4 — Trade bias -->
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">STEP 4</span>
          Analyst Verdict &amp; Trade Bias
        </div>
        <div class="summary-box">
          <p>
            For <strong>${result.currency}</strong>, the COT data shows a
            <strong style="color:${result.bias === 'bull' ? 'var(--bull)' : result.bias === 'bear' ? 'var(--bear)' : 'var(--muted)'}">
              ${result.bias === 'bull' ? 'BULLISH' : result.bias === 'bear' ? 'BEARISH' : 'NEUTRAL'}
            </strong>
            disposition heading into the upcoming trading week.
            NC net positioning stands at <strong class="${getClass(result.curr.nc_net)}">${formatSigned(result.curr.nc_net)}</strong> contracts,
            with a latest week-over-week shift of <strong class="${getClass(result.nc_chg_net)}">${formatSigned(result.nc_chg_net)}</strong>.
            Commercial hedgers show a net change of <strong class="${getClass(result.c_chg_net)}">${formatSigned(result.c_chg_net)}</strong> contracts.
            Z-score composite: <strong>${formatSigned(result.totalScore)}</strong> / ±${result.maxScore} → <strong>${result.bullPct}%</strong> bull.
          </p>
          ${_buildTradeBiasHTML(result)}
        </div>
      </div>

    </div>
  `;
}

/* ============================================================
   PAIR RESULT BLOCK
   ============================================================ */

function buildPairResult(baseResult, quoteResult, pairResult) {
  const pairClass = pairResult.bias === 'bull' ? 'bull' : pairResult.bias === 'bear' ? 'bear' : 'neutral';

  const conflictBanner = pairResult.cotPairConflict ? `
    <div class="pair-conflict-banner">
      <div class="pcb-header">
        <span class="pcb-icon">⚠️</span>
        <strong>Pair-level signal conflict detected</strong>
      </div>
      <p class="pcb-body">
        The z-score pair score (<strong>${pairResult.zBias.toUpperCase()}</strong>, Pair Score ${formatSigned(pairResult.pairScore)})
        and the COT Index pair-level structural signal (<strong>${pairResult.cotPairSignal.toUpperCase()}</strong>) point in opposite directions.
        Per the analytical hierarchy, COT Index structural context takes priority over 3-week z-score momentum.
        This pair is in a transition or contested phase.
        <strong>Lower conviction applies — do not trade the full z-score bias. Wait for the two layers to converge.</strong>
      </p>
    </div>` : '';

  return `
    <div class="section-panel pair-result">
      <div class="section-panel-title">
        <span class="step-badge">PAIR</span>
        Pair Sentiment · ${baseResult.currency}/${quoteResult.currency}
      </div>

      ${conflictBanner}

      <div class="pair-verdict ${pairClass}">
        <div class="pair-left">
          <div class="pair-tag">PAIR VERDICT</div>
          <div class="pair-title">${pairResult.title}</div>
          <div class="pair-subtitle">${pairResult.reason}</div>
          <div class="pair-badge-row">
            <span class="pair-chip ${baseResult.bias}">${baseResult.currency} ${baseResult.bias.toUpperCase()} · ${formatSigned(baseResult.totalScore)}</span>
            <span class="pair-chip ${quoteResult.bias}">${quoteResult.currency} ${quoteResult.bias.toUpperCase()} · ${formatSigned(quoteResult.totalScore)}</span>
            <span class="pair-chip ${pairClass}">PAIR SCORE ${formatSigned(pairResult.pairScore)}</span>
          </div>
        </div>
        <div class="verdict-icon">${pairResult.bias === 'bull' ? '📈' : pairResult.bias === 'bear' ? '📉' : '➡️'}</div>
      </div>

      <div class="formula-block">
        <div class="f-line">
          <span class="f-label">Pair Formula (z-score)</span>
          <span class="f-eq">=</span>
          <span class="f-val">${baseResult.currency} ${formatSigned(baseResult.totalScore)} − ${quoteResult.currency} ${formatSigned(quoteResult.totalScore)}</span>
          <span class="f-eq">=</span>
          <span class="f-result ${getClass(pairResult.pairScore)}">${formatSigned(pairResult.pairScore)}</span>
        </div>
        <div class="f-line">
          <span class="f-label">COT Index pair signal</span>
          <span class="f-eq">=</span>
          <span class="f-val ${pairResult.cotPairSignal === 'bull' ? 'pos' : pairResult.cotPairSignal === 'bear' ? 'neg' : ''}">
            ${pairResult.cotPairSignal.toUpperCase()}${pairResult.cotPairConflict ? ' · overrides z-score' : ''}
          </span>
        </div>
        <div class="f-line">
          <span class="f-label">Effective pair bias</span>
          <span class="f-eq">=</span>
          <span class="f-result ${pairClass === 'bull' ? 'pos' : pairClass === 'bear' ? 'neg' : ''}">
            ${pairResult.bias.toUpperCase()}
            ${pairResult.cotPairConflict ? `<span style="color:var(--muted);font-size:11px">(adjusted from ${pairResult.zBias.toUpperCase()})</span>` : ''}
          </span>
        </div>
      </div>

      ${_buildCotIndexAgreementBlock(baseResult, quoteResult)}
    </div>
  `;
}

/* ============================================================
   COT INDEX SECTION
   ============================================================ */

function buildCotIndexSection(cotIndex, currency, currentNcNet) {
  if (!cotIndex.hasData) {
    return `
      <div class="section-panel">
        <div class="section-panel-title">
          <span class="step-badge">COT INDEX</span>
          Historical Context · ${currency}
          <i class="info" data-tip="The COT Index normalises current NC Net within its historical range. Below 20 = extreme short. Above 80 = extreme long.">?</i>
        </div>
        <div class="cot-index-empty">
          <div class="cot-index-empty-icon">📊</div>
          <p>No historical range entered for ${currency}.</p>
          <p class="cot-index-empty-sub">
            Fill in the 26W and 52W NC Net high &amp; low values in the input form above to unlock COT Index analysis —
            the single most important upgrade to your confidence scoring.
          </p>
          <a class="cot-index-empty-link" href="https://www.barchart.com/forex/cot-reports" target="_blank" rel="noopener">
            Find the range on barchart.com ↗
          </a>
        </div>
      </div>`;
  }

  const { cotIdx26, zone26, cotIdx52, zone52, conviction, convictionClass } = cotIndex;

  const card26 = cotIdx26 !== null ? `
    <div class="cot-index-card">
      <div class="cot-index-card-label">26-Week Index</div>
      <div class="cot-index-card-value">${cotIdx26}</div>
      <div class="cot-zone-pill ${zone26.signal}">${zone26.label}</div>
    </div>` : '';

  const card52 = cotIdx52 !== null ? `
    <div class="cot-index-card">
      <div class="cot-index-card-label">52-Week Index</div>
      <div class="cot-index-card-value">${cotIdx52}</div>
      <div class="cot-zone-pill ${zone52.signal}">${zone52.label}</div>
    </div>` : '';

  const convCard = `
    <div class="cot-index-card cot-conviction-card">
      <div class="cot-index-card-label">Window Agreement</div>
      <div class="cot-conviction-value ${convictionClass}">${conviction}</div>
      <div class="cot-zone-pill ${convictionClass}">
        ${convictionClass === 'bull' ? 'Contrarian Bullish' : convictionClass === 'bear' ? 'Reversal Watch' : 'Trend Continuation'}
      </div>
    </div>`;

  return `
    <div class="section-panel">
      <div class="section-panel-title">
        <span class="step-badge">COT INDEX</span>
        Historical Context · ${currency}
        <i class="info" data-tip="Normalises current NC Net within its historical range. Below 20 = extreme short (contrarian bullish). Above 80 = extreme long (reversal watch).">?</i>
      </div>
      <div class="cot-index-formula">
        <span class="cot-formula-label">Formula</span>
        <span class="cot-formula-body">(Current NC Net ${formatSigned(currentNcNet)} − Min) ÷ (Max − Min) × 100</span>
      </div>
      <div class="cot-index-grid">${card26}${card52}${convCard}</div>
      <div class="cot-scale-wrap">
        <div class="cot-scale-track">
          <div class="cot-scale-zone cot-zone-extreme-bull"><span>0–20</span><span class="cot-zone-label">Extreme Short</span></div>
          <div class="cot-scale-zone cot-zone-trend"><span>20–80</span><span class="cot-zone-label">Trend Zone</span></div>
          <div class="cot-scale-zone cot-zone-extreme-bear"><span>80–100</span><span class="cot-zone-label">Extreme Long</span></div>
        </div>
        <div class="cot-markers-row">${_buildCotScaleMarkers(cotIdx26, cotIdx52)}</div>
      </div>
      <div class="cot-zone-legend">
        <div class="cot-legend-item bull"><span class="cot-legend-dot"></span>0–20 · Extreme Short → contrarian bullish signal</div>
        <div class="cot-legend-item neutral"><span class="cot-legend-dot"></span>20–80 · Trend Zone → follow NC momentum</div>
        <div class="cot-legend-item bear"><span class="cot-legend-dot"></span>80–100 · Extreme Long → reversal watch, crowded trade</div>
      </div>
    </div>`;
}

/* ============================================================
   PRIVATE RENDER HELPERS
   ============================================================ */

function _renderNetTableRows(result) {
  return result.weeks.map((week, i) => {
    if (!week.nc_long && !week.nc_short && !week.c_long && !week.c_short) return '';
    const label = week.date ? formatDate(week.date) : `Week ${i + 1}`;
    return `
      <tr>
        <td><span class="mono" style="color:var(--muted)">${label}</span></td>
        <td class="mono">${formatNumber(week.nc_long)}</td>
        <td class="mono">${formatNumber(week.nc_short)}</td>
        <td class="mono ${getClass(week.nc_net)}">${formatSigned(week.nc_net)}</td>
        <td class="mono">${formatNumber(week.c_long)}</td>
        <td class="mono">${formatNumber(week.c_short)}</td>
        <td class="mono ${getClass(week.c_net)}">${formatSigned(week.c_net)}</td>
      </tr>`;
  }).join('');
}

function _renderFormulaRows(result) {
  let html = '';
  for (let i = 0; i < result.filledWeeks.length - 1; i++) {
    const prev    = result.filledWeeks[i];
    const curr    = result.filledWeeks[i + 1];
    const ncDelta = curr.nc_net - prev.nc_net;
    const cDelta  = curr.c_net  - prev.c_net;

    html += `
      <div style="margin-bottom:14px">
        <div class="formula-header">${formatDate(prev.date)} → ${formatDate(curr.date)}</div>
        <div class="formula-block">
          <div class="f-line"><span class="f-label">NC Net (${formatDate(prev.date)})</span><span class="f-eq">=</span><span class="f-val">${formatNumber(prev.nc_long)} − ${formatNumber(prev.nc_short)}</span><span class="f-eq">=</span><span class="f-result ${getClass(prev.nc_net)}">${formatSigned(prev.nc_net)}</span></div>
          <div class="f-line"><span class="f-label">NC Net (${formatDate(curr.date)})</span><span class="f-eq">=</span><span class="f-val">${formatNumber(curr.nc_long)} − ${formatNumber(curr.nc_short)}</span><span class="f-eq">=</span><span class="f-result ${getClass(curr.nc_net)}">${formatSigned(curr.nc_net)}</span></div>
          <div class="f-line"><span class="f-label">NC Net Change (WoW)</span><span class="f-eq">=</span><span class="f-val">${formatSigned(curr.nc_net)} − ${formatSigned(prev.nc_net)}</span><span class="f-eq">=</span><span class="f-result ${getClass(ncDelta)}">${formatSigned(ncDelta)}</span></div>
          <div style="height:6px"></div>
          <div class="f-line"><span class="f-label">COM Net (${formatDate(prev.date)})</span><span class="f-eq">=</span><span class="f-val">${formatNumber(prev.c_long)} − ${formatNumber(prev.c_short)}</span><span class="f-eq">=</span><span class="f-result ${getClass(prev.c_net)}">${formatSigned(prev.c_net)}</span></div>
          <div class="f-line"><span class="f-label">COM Net (${formatDate(curr.date)})</span><span class="f-eq">=</span><span class="f-val">${formatNumber(curr.c_long)} − ${formatNumber(curr.c_short)}</span><span class="f-eq">=</span><span class="f-result ${getClass(curr.c_net)}">${formatSigned(curr.c_net)}</span></div>
          <div class="f-line"><span class="f-label">COM Net Change (WoW)</span><span class="f-eq">=</span><span class="f-val">${formatSigned(curr.c_net)} − ${formatSigned(prev.c_net)}</span><span class="f-eq">=</span><span class="f-result ${getClass(cDelta)}">${formatSigned(cDelta)}</span></div>
        </div>
      </div>`;
  }
  return html;
}

function _renderSignalCards(signals) {
  return signals.map((s) => `
    <div class="signal-card ${s.type}">
      <div class="signal-card-row">
        <span class="signal-desc">${s.desc}</span>
        <span class="signal-icon">${s.type === 'bull' ? '📈' : s.type === 'bear' ? '📉' : '➡️'}</span>
      </div>
      ${s.note ? `<div class="signal-note">${s.note}</div>` : ''}
    </div>
  `).join('');
}

function _buildTradeBiasHTML(result) {
  const { conviction, cotIndex, ncVelocity, bias, zBias } = result;
  const tier = conviction.tier;

  /* Velocity warning */
  let velocityHTML = '';
  if (ncVelocity && ncVelocity.rapid) {
    const icon   = ncVelocity.extreme ? '🚨' : '⚠️';
    const dirStr = ncVelocity.direction === 'unwind'
      ? `NC Net declined <strong>${ncVelocity.changePct}%</strong> in one week (${formatSigned(ncVelocity.from)} → ${formatSigned(ncVelocity.to)})`
      : `NC Net surged <strong>${ncVelocity.changePct}%</strong> in one week (${formatSigned(ncVelocity.from)} → ${formatSigned(ncVelocity.to)})`;
    const msgStr = ncVelocity.direction === 'unwind'
      ? 'This magnitude of unwind in a single week suggests forced liquidation or early reversal conditions. Treat the current net positioning as a snapshot in transition — verify with the next report before assuming a new directional trend.'
      : 'A rapid single-week accumulation may indicate strong institutional conviction or short-squeeze dynamics. Verify with the next COT release before assuming continuation is confirmed.';

    velocityHTML = `
      <div class="trade-bias-velocity ${ncVelocity.extreme ? 'extreme' : 'warn'}">
        <span class="tbv-icon">${icon}</span>
        <div class="tbv-body"><strong>Rapid positioning shift detected</strong> — ${dirStr}. ${msgStr}</div>
      </div>`;
  }

  /* Conviction tier banner */
  const tierCls = { HIGH_CONVICTION: 'tier-high', MODERATE: 'tier-moderate', LOW_CONVICTION: 'tier-low', EXTREME_RISK: 'tier-extreme' };
  const cls = tierCls[tier] || 'tier-moderate';

  const convictionBanner = `
    <div class="trade-bias-conviction ${cls}">
      <div class="tbc-header">
        <strong class="tbc-headline">${conviction.headline}</strong>
        ${conviction.overrideApplied ? '<span class="tbc-override-badge">COT Index override</span>' : ''}
      </div>
      <p class="tbc-detail">${conviction.detail}</p>
    </div>`;

  /* Action line */
  let actionLine = '';

  if (tier === 'HIGH_CONVICTION') {
    actionLine = bias === 'bull'
      ? `<p><strong>Trade Bias:</strong> 🟢 <strong>High conviction — favour buying dips.</strong> Look for long entries on pullbacks to key support, aligned with macro catalysts and technical structure. Signal alignment across all layers supports full, disciplined position sizing.</p>`
      : `<p><strong>Trade Bias:</strong> 🟢 <strong>High conviction — favour selling rallies.</strong> Look for short entries on reactions to resistance with macro and technical confluence. Continued long liquidation in upcoming reports would serve as further confirmation.</p>`;

  } else if (tier === 'MODERATE') {
    actionLine = bias === 'bull'
      ? `<p><strong>Trade Bias:</strong> 🟡 <strong>Moderate bullish lean — conditional buy dips.</strong> Favour long setups but apply reduced position sizing relative to a high-conviction environment. Require stronger technical confirmation before committing full exposure.</p>`
      : bias === 'bear'
      ? `<p><strong>Trade Bias:</strong> 🟡 <strong>Moderate bearish lean — conditional sell rallies.</strong> Favour short setups with reduced sizing. Require clear technical breaks and momentum confirmation before full commitment.</p>`
      : `<p><strong>Trade Bias:</strong> ⚪ <strong>Stand aside.</strong> Mixed signals — no directional edge is present. Preserve capital and wait for a cleaner setup before deploying risk.</p>`;

  } else if (tier === 'LOW_CONVICTION') {
    const favoured = conviction.effectiveBias;
    actionLine = `<p><strong>Trade Bias:</strong> ⚠️ <strong>Low conviction — do not trade the full z-score bias.</strong>
      ${favoured !== 'neutral'
        ? `COT Index context leans ${favoured.toUpperCase()}, but short-term momentum disagrees. If trading, use minimal position size with tight stops and be prepared to exit quickly. The preferred approach is to wait for the two layers to converge.`
        : 'Both layers are misaligned. Stand aside until signals reconcile.'
      }</p>`;

  } else if (tier === 'EXTREME_RISK') {
    const cotDir = cotIndex.convictionClass;
    if (conviction.overrideApplied) {
      actionLine = cotDir === 'bear'
        ? `<p><strong>Trade Bias:</strong> ⛔ <strong>Extreme long positioning — crowded trade.</strong> Avoid new aggressive long positions. This is not a buy-dips environment — it is a reduce-and-protect environment. If already long, tighten stops and consider trimming. Wait for meaningful positioning unwind in upcoming reports before re-evaluating.</p>`
        : `<p><strong>Trade Bias:</strong> ⛔ <strong>Extreme short positioning — stretched bearish structure.</strong> Avoid pressing new shorts at current positioning levels. The risk of a sharp counter-trend squeeze is elevated. Wait for further confirmation that positioning is normalising before acting on the bearish z-score momentum.</p>`;
    } else {
      actionLine = cotDir === 'bull'
        ? `<p><strong>Trade Bias:</strong> ⛔ <strong>Extreme contrarian bullish setup — high conviction, timing-dependent.</strong> The structural case is strong, but extreme COT readings are not precise timing signals. Do not chase. Wait for a technical trigger: a clear base formation, bullish price reversal, or key support confirmation before entering long.</p>`
        : `<p><strong>Trade Bias:</strong> ⛔ <strong>Extreme long positioning + bearish momentum — elevated reversal risk.</strong> Avoid new longs. Existing long holders should materially reduce exposure. Only engage short positions with strict technical confirmation and disciplined risk management — do not oversize in an already-volatile unwinding environment.</p>`;
    }
  }

  return `${convictionBanner}${velocityHTML}<div class="divider"></div>${actionLine}`;
}

function _buildCotIndexAgreementBlock(baseResult, quoteResult) {
  const bIdx = baseResult.cotIndex;
  const qIdx = quoteResult.cotIndex;
  if (!bIdx.hasData && !qIdx.hasData) return '';

  const rows = [];

  if (bIdx.hasData) {
    rows.push(`
      <div class="pair-cot-row">
        <span class="pair-cot-currency">${baseResult.currency}</span>
        ${bIdx.cotIdx26 !== null ? `<span class="cot-zone-pill ${bIdx.zone26.signal}">26W: ${bIdx.cotIdx26}</span>` : ''}
        ${bIdx.cotIdx52 !== null ? `<span class="cot-zone-pill ${bIdx.zone52.signal}">52W: ${bIdx.cotIdx52}</span>` : ''}
        <span class="cot-zone-pill ${bIdx.convictionClass}">${bIdx.conviction}</span>
      </div>`);
  }

  if (qIdx.hasData) {
    rows.push(`
      <div class="pair-cot-row">
        <span class="pair-cot-currency">${quoteResult.currency}</span>
        ${qIdx.cotIdx26 !== null ? `<span class="cot-zone-pill ${qIdx.zone26.signal}">26W: ${qIdx.cotIdx26}</span>` : ''}
        ${qIdx.cotIdx52 !== null ? `<span class="cot-zone-pill ${qIdx.zone52.signal}">52W: ${qIdx.cotIdx52}</span>` : ''}
        <span class="cot-zone-pill ${qIdx.convictionClass}">${qIdx.conviction}</span>
      </div>`);
  }

  return `
    <div class="pair-cot-index-block">
      <div class="pair-cot-title">COT Index · Pair View</div>
      ${rows.join('')}
    </div>`;
}

function _buildCotScaleMarkers(cotIdx26, cotIdx52) {
  const COLLISION = 8;

  if (cotIdx26 !== null && cotIdx52 !== null && Math.abs(cotIdx26 - cotIdx52) < COLLISION) {
    const leftPct = Math.min(93, Math.max(7, Math.round((cotIdx26 + cotIdx52) / 2)));
    return `
      <div class="cot-marker cot-marker-split" style="left:${leftPct}%;transform:translateX(-50%);">
        <div class="cot-marker-dot cot-marker-dot-split"></div>
        <div class="cot-marker-value cot-marker-value-split">${cotIdx26}</div>
        <div class="cot-marker-tag cot-marker-tag-split">26W · 52W</div>
      </div>`;
  }

  const entries = [];
  if (cotIdx26 !== null) entries.push({ value: cotIdx26, sub: '26W', cls: 'cot-marker-26' });
  if (cotIdx52 !== null) entries.push({ value: cotIdx52, sub: '52W', cls: 'cot-marker-52' });

  return entries.map((m) => {
    const leftPct = Math.min(93, Math.max(7, m.value));
    return `
      <div class="cot-marker ${m.cls}" style="left:${leftPct}%;transform:translateX(-50%);">
        <div class="cot-marker-dot"></div>
        <div class="cot-marker-value">${m.value}</div>
        <div class="cot-marker-tag">${m.sub}</div>
      </div>`;
  }).join('');
}
/* ============================================================
   FRESHNESS BLOCK
   Takes the view object from buildFreshnessView() (freshness.js).
   ============================================================ */

function _escHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildFreshnessBlock(view) {
  const banners = view.banners.map((b) => `
    <div class="fr-banner fr-banner-${b.level}" role="${b.level === 'info' ? 'note' : 'alert'}">${_escHtml(b.text)}</div>`).join('');

  const basisTag = { scheduled: 'scheduled time', detected: 'first seen by updater' }[view.publishedBasis];
  const published = basisTag
    ? `${_escHtml(view.published)} <span class="fr-tag">${basisTag}</span>`
    : _escHtml(view.published);

  const checked = view.checked
    ? `<div class="fr-value">${_escHtml(view.checked)}</div>
       <div class="fr-sub">${_escHtml(view.checkedEt)} US Eastern</div>`
    : `<div class="fr-value">Not yet</div>`;

  return `
    ${banners}
    <div class="fr-card fr-${view.level}">
      <div class="fr-title">
        <span class="fr-dot" aria-hidden="true"></span>
        <h2>${_escHtml(view.weekendLabel)}</h2>
      </div>
      <div class="fr-grid">
        <div>
          <div class="fr-label">Report as of</div>
          <div class="fr-value">${_escHtml(view.asOf)}</div>
        </div>
        <div class="fr-more">
          <div class="fr-label">Published by CFTC</div>
          <div class="fr-value">${published}</div>
          <div class="fr-sub">${_escHtml(view.publishedEt)} US Eastern</div>
        </div>
        <div class="fr-more">
          <div class="fr-label">Last checked for new data</div>
          ${checked}
        </div>
      </div>
      <div class="fr-tz">Times in Manila (Asia/Manila)</div>
    </div>`;
}
