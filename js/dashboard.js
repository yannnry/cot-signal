/* ============================================================
   dashboard.js — Pair Dashboard Module (IIFE)
   Requires: utils.js, analysis.js, render.js, ui.js loaded first.
   Listens for: 'cotDataImported' CustomEvent from data-loader.js.
   ============================================================ */

(function () {
  'use strict';

  /* ── All 28 valid pairs ── */
  const VALID_PAIRS = [
    ['AUD','USD'], ['GBP','USD'], ['EUR','USD'], ['USD','CAD'], ['USD','CHF'],
    ['USD','JPY'], ['NZD','USD'], ['GBP','AUD'], ['AUD','CAD'], ['EUR','AUD'],
    ['AUD','JPY'], ['AUD','CHF'], ['AUD','NZD'], ['GBP','CAD'], ['EUR','GBP'],
    ['GBP','JPY'], ['GBP','CHF'], ['GBP','NZD'], ['EUR','CAD'], ['CAD','JPY'],
    ['CAD','CHF'], ['NZD','CAD'], ['EUR','JPY'], ['EUR','CHF'], ['EUR','NZD'],
    ['CHF','JPY'], ['NZD','JPY'], ['NZD','CHF'],
  ];

  /* ── Module state ── */
  let _currResults = {};
  let _pairResults = {};
  let _floatNav    = null;

  /* ── Listen for import ── */
  document.addEventListener('cotDataImported', (e) => {
    _closeDetail();   // new data: an open drawer would show the old report
    _runAllAnalyses(e.detail);
  });


  /* ============================================================
     ANALYSIS
     ============================================================ */

  function _runAllAnalyses(data) {
    _currResults = {};
    _pairResults = {};

    Object.entries(data).forEach(([code, { weeks, range }]) => {
      const r = analyzeCurrency(code, weeks, range);
      if (r.valid) _currResults[code] = r;
    });

    const available = VALID_PAIRS.filter(([b, q]) => _currResults[b] && _currResults[q]);

    available.forEach(([b, q]) => {
      _pairResults[`${b}/${q}`] = compareCurrencies(_currResults[b], _currResults[q]);
    });

    _renderDashboard(available);
  }

  /* ============================================================
     DASHBOARD RENDER
     ============================================================ */

  function _renderDashboard(pairs) {
    const section = document.getElementById('pairDashboard');
    if (!section) return;

    const bulls    = pairs.filter(([b, q]) => _pairResults[`${b}/${q}`]?.bias === 'bull').length;
    const bears    = pairs.filter(([b, q]) => _pairResults[`${b}/${q}`]?.bias === 'bear').length;
    const neutrals = pairs.length - bulls - bears;

    section.innerHTML = `
      <div class="db-inner">
        <div class="db-header">
          <div class="db-header-left">
            <div class="db-eyebrow">Automated · Instant Analysis</div>
            <h2 class="db-title">Pair Dashboard</h2>
            <p class="db-sub">
              ${pairs.length} pair${pairs.length !== 1 ? 's' : ''} analysed automatically ·
              <span class="db-hint-pulse" id="dbHintPulse">👆 Click any row to view full COT breakdown</span>
            </p>
          </div>
          <div class="db-summary-row">
            <button class="db-summary-card bull db-filter-shortcut" data-filter="bull">
              <span class="db-summary-count">${bulls}</span>
              <span class="db-summary-label">📈 Bullish</span>
            </button>
            <button class="db-summary-card bear db-filter-shortcut" data-filter="bear">
              <span class="db-summary-count">${bears}</span>
              <span class="db-summary-label">📉 Bearish</span>
            </button>
            <button class="db-summary-card neutral db-filter-shortcut" data-filter="neutral">
              <span class="db-summary-count">${neutrals}</span>
              <span class="db-summary-label">➡️ Neutral</span>
            </button>
          </div>
        </div>

        <div class="db-toolbar">
          <div class="db-filters" id="dbFilters">
            <button class="db-filter-btn active" data-filter="all">All <span class="db-fc">${pairs.length}</span></button>
            <button class="db-filter-btn" data-filter="bull">📈 Bullish <span class="db-fc">${bulls}</span></button>
            <button class="db-filter-btn" data-filter="bear">📉 Bearish <span class="db-fc">${bears}</span></button>
            <button class="db-filter-btn" data-filter="neutral">➡️ Neutral <span class="db-fc">${neutrals}</span></button>
          </div>
          <button class="db-tour-btn" id="dbTourBtn" title="Start guided tour">❓ Tour</button>
        </div>

        <div class="db-table-scroll">
          <table class="db-table" id="dbTable">
            <thead>
              <tr>
                <th class="db-th-pair">Currency Pair</th>
                <th>Base Verdict</th>
                <th>Quote Verdict</th>
                <th>Pair Bias</th>
                <th>Score</th>
                <th class="db-th-action"></th>
              </tr>
            </thead>
            <tbody id="dbTableBody">
              ${pairs.map(([b, q]) => _renderRow(b, q)).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    section.style.display = 'block';
    setTimeout(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }), 180);

    /* Filter buttons */
    section.querySelectorAll('.db-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        section.querySelectorAll('.db-filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        _filterRows(btn.dataset.filter);
      });
    });

    /* Summary card shortcuts */
    section.querySelectorAll('.db-filter-shortcut').forEach((card) => {
      card.addEventListener('click', () => {
        const f = card.dataset.filter;
        section.querySelectorAll('.db-filter-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.filter === f);
        });
        _filterRows(f);
      });
    });

    /* Row click → detail drawer */
    section.querySelectorAll('.db-row').forEach((row) => {
      row.addEventListener('click', () => {
        const [b, q] = row.dataset.pair.split('/');
        _openDetail(b, q);
      });
    });

    document.getElementById('dbTourBtn')?.addEventListener('click', _startTour);

    if (!localStorage.getItem('cot_dash_tour_done')) {
      setTimeout(_startTour, 800);
    }
  }

  function _renderRow(b, q) {
    const key   = `${b}/${q}`;
    const pr    = _pairResults[key];
    const br    = _currResults[b];
    const qr    = _currResults[q];
    if (!pr || !br || !qr) return '';

    const pBias  = pr.bias;
    const bBias  = br.bias;
    const qBias  = qr.bias;
    const score  = pr.pairScore;
    const sClass = score > 0 ? 'pos' : score < 0 ? 'neg' : '';

    const verdictLabel = { bull: '▲ Bull', bear: '▼ Bear', neutral: '■ Neutral' };
    const biasLabel    = { bull: '📈 Bullish', bear: '📉 Bearish', neutral: '➡️ Neutral' };

    return `
      <tr class="db-row" data-pair="${key}" data-bias="${pBias}">
        <td class="db-pair-cell">
          <div class="db-pair-code">${b}<span class="db-pair-sep">/</span>${q}</div>
          <div class="db-pair-cta">Click to analyse →</div>
        </td>
        <td><span class="db-tag ${bBias}">${verdictLabel[bBias]}</span></td>
        <td><span class="db-tag ${qBias}">${verdictLabel[qBias]}</span></td>
        <td><span class="db-bias-badge ${pBias}">${biasLabel[pBias]}</span></td>
        <td><span class="db-score ${sClass}">${score >= 0 ? '+' : ''}${score}</span></td>
        <td class="db-action-cell">
          <button class="db-open-btn ${pBias}" tabindex="-1">View →</button>
        </td>
      </tr>`;
  }

  function _filterRows(filter) {
    document.querySelectorAll('#dbTableBody .db-row').forEach((row) => {
      row.style.display = (filter === 'all' || row.dataset.bias === filter) ? '' : 'none';
    });
  }

  /* ============================================================
     FLOAT NAV PORTAL
     Appended to <body> to escape transformed ancestors
     (transformed containers break position:fixed).
     ============================================================ */

  function _createFloatNav() {
    _destroyFloatNav();

    const nav = document.createElement('div');
    nav.className = 'pd-float-nav';
    nav.id = 'pdFloatNav';
    nav.innerHTML = `
      <button class="pd-float-btn" id="pdTopBtn" title="Back to top">
        <span class="pd-float-icon">⬆️</span>
        <span class="pd-float-label">Top</span>
        <span class="pd-float-tip">Back to Top</span>
      </button>
      <div class="pd-float-divider"></div>
      <button class="pd-float-btn" id="pdJumpPairBtn" title="Jump to Pair Sentiment">
        <span class="pd-float-icon">📊</span>
        <span class="pd-float-label">Pair</span>
        <span class="pd-float-tip">Jump to Pair Sentiment</span>
      </button>
      <div class="pd-float-divider"></div>
      <button class="pd-float-btn" id="pdLegendBtn" title="Pair Verdict Legend">
        <span class="pd-float-icon">📖</span>
        <span class="pd-float-label">Legend</span>
        <span class="pd-float-tip">Pair Verdict Legend</span>
      </button>
    `;

    document.body.appendChild(nav);
    _floatNav = nav;
    return nav;
  }

  function _destroyFloatNav() {
    if (_floatNav) { _floatNav.remove(); _floatNav = null; }
    document.getElementById('pdFloatNav')?.remove();
  }

  /* ============================================================
     DETAIL DRAWER
     ============================================================ */

  function _openDetail(baseCode, quoteCode) {
    const br = _currResults[baseCode];
    const qr = _currResults[quoteCode];
    if (!br || !qr) return;

    const key      = `${baseCode}/${quoteCode}`;
    const pr       = _pairResults[key] || compareCurrencies(br, qr);
    const pClass   = pr.bias;
    const biasText = { bull: '▲ Bullish', bear: '▼ Bearish', neutral: '■ Neutral' }[pClass];

    const overlay = document.getElementById('pairDetailOverlay');
    const content = document.getElementById('pairDetailContent');
    if (!overlay || !content) return;

    /* Highlight active row */
    document.querySelectorAll('.db-row').forEach((r) => r.classList.remove('db-row-active'));
    document.querySelector(`.db-row[data-pair="${key}"]`)?.classList.add('db-row-active');

    content.innerHTML = `
      <div class="pd-sticky-header">
        <div class="pd-header-inner">
          <div class="pd-header-left">
            <div class="pd-eyebrow">COT Full Analysis</div>
            <div class="pd-pair-title">
              <span class="pd-pair-code ${pClass}">${baseCode}<span class="pd-sep">/</span>${quoteCode}</span>
              <span class="pd-bias-chip ${pClass}">${biasText}</span>
            </div>
          </div>
          <div class="pd-actions">
            <button class="pd-btn pd-save-btn" id="pdSaveBtn">💾 Save Report</button>
            <button class="pd-btn pd-close-btn" id="pdCloseBtn">✕ Close</button>
          </div>
        </div>
      </div>

      <div class="pd-body">
        <div class="pd-section-label">
          <span>${baseCode} · Base Currency</span>
          <div class="pd-label-line"></div>
        </div>
        ${buildCurrencyResult(br)}

        <div class="pd-section-label">
          <span>${quoteCode} · Quote Currency</span>
          <div class="pd-label-line"></div>
        </div>
        ${buildCurrencyResult(qr)}

        <div id="pdPairAnchor" aria-hidden="true"></div>

        <div class="pd-section-label">
          <span>${baseCode}/${quoteCode} · Pair Sentiment</span>
          <div class="pd-label-line"></div>
        </div>
        ${buildPairResult(br, qr, pr)}

        <div style="height:80px"></div>
      </div>
    `;

    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    content.scrollTop = 0;

    /* Animate score bars */
    requestAnimationFrame(() => {
      setTimeout(() => {
        content.querySelectorAll('.score-bar-fill').forEach((el) => {
          el.style.width = `${el.dataset.pct || 0}%`;
        });
      }, 120);
    });

    /* Drawer button events */
    document.getElementById('pdCloseBtn')?.addEventListener('click', _closeDetail);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) _closeDetail(); });
    document.getElementById('pdSaveBtn')?.addEventListener('click', () => _saveReport(br, qr, pr));
    document.addEventListener('keydown', _escHandler);

    /* Float nav portal */
    const nav = _createFloatNav();
    requestAnimationFrame(() => nav.classList.add('pd-float-nav-visible'));

    nav.querySelector('#pdTopBtn')?.addEventListener('click', () => {
      content.scrollTo({ top: 0, behavior: 'smooth' });
    });

    nav.querySelector('#pdJumpPairBtn')?.addEventListener('click', () => {
      const anchor  = content.querySelector('#pdPairAnchor');
      if (!anchor) return;
      const headerH  = content.querySelector('.pd-sticky-header')?.offsetHeight ?? 0;
      const targetTop = anchor.getBoundingClientRect().top
                      - content.getBoundingClientRect().top
                      + content.scrollTop
                      - headerH - 16;
      content.scrollTo({ top: targetTop, behavior: 'smooth' });
    });

    nav.querySelector('#pdLegendBtn')?.addEventListener('click', () => {
      document.getElementById('legendOverlay')?.classList.add('open');
    });

    _initDrawerScrollSpy(content, nav);
  }

  function _initDrawerScrollSpy(contentEl, navEl) {
    const topBtn = navEl.querySelector('#pdTopBtn');
    if (!topBtn) return;

    function onScroll() {
      topBtn.classList.toggle('pd-float-btn-visible', contentEl.scrollTop > 200);
    }

    contentEl.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function _closeDetail() {
    const overlay = document.getElementById('pairDetailOverlay');
    overlay?.classList.remove('open');
    document.body.style.overflow = '';
    document.querySelectorAll('.db-row').forEach((r) => r.classList.remove('db-row-active'));
    document.removeEventListener('keydown', _escHandler);
    _destroyFloatNav();
    document.getElementById('legendOverlay')?.classList.remove('open');
  }

  function _escHandler(e) {
    if (e.key !== 'Escape') return;
    const legendOverlay = document.getElementById('legendOverlay');
    if (legendOverlay?.classList.contains('open')) {
      legendOverlay.classList.remove('open');
    } else {
      _closeDetail();
    }
  }

  /* ── Save report ── */

  function _saveReport(br, qr, pr) {
    const id = Date.now().toString();
    localStorage.setItem(`cot_report_${id}`, JSON.stringify({
      timestamp: Number(id),
      baseResult: br,
      quoteResult: qr,
      pairResult: pr,
    }));
    Object.keys(localStorage)
      .filter((k) => k.startsWith('cot_report_'))
      .forEach((k) => {
        const ts = Number(k.replace('cot_report_', ''));
        if (!isNaN(ts) && Date.now() - ts > 86_400_000) localStorage.removeItem(k);
      });
    window.open(`report.html?id=${id}`, '_blank');
  }

  /* ============================================================
     DRIVER.JS ONBOARDING TOUR
     ============================================================ */

  function _startTour() {
    const driverFn = window?.driver?.js?.driver ?? window?.driver ?? null;

    if (typeof driverFn !== 'function') {
      console.warn('[COT Dashboard] Driver.js not loaded — tour unavailable.');
      return;
    }

    const d = driverFn({
      showProgress:   true,
      animate:        true,
      overlayOpacity: 0.72,
      allowClose:     true,
      doneBtnText:    '✓ Got it!',
      closeBtnText:   'Skip',
      nextBtnText:    'Next →',
      prevBtnText:    '← Back',
      onDestroyStarted() {
        localStorage.setItem('cot_dash_tour_done', '1');
        d.destroy();
      },
      steps: [
        {
          element: '#pairDashboard',
          popover: {
            title:       '📊 Pair Dashboard',
            description: 'The latest CFTC report is loaded automatically and <strong>all 28 pairs are analysed for you</strong>. Nothing to upload or type.',
            side: 'top', align: 'start',
          },
        },
        {
          element: '#dbFilters',
          popover: {
            title:       '🔍 Filter by Bias',
            description: 'Instantly narrow down to only <strong>Bullish</strong>, <strong>Bearish</strong>, or <strong>Neutral</strong> pairs. The count badges update live.',
            side: 'bottom', align: 'start',
          },
        },
        {
          element: '#dbTableBody .db-row:first-child .db-pair-cell',
          popover: {
            title:       '👆 Click Any Pair Row',
            description: 'Clicking a row opens a <strong>full-screen analysis drawer</strong> — Steps 1–4, COT Index, Historical Context, and Trade Bias — all pre-calculated.',
            side: 'right', align: 'center',
          },
        },
        {
          element: '#dbTableBody .db-row:first-child .db-open-btn',
          popover: {
            title:       '📈 "View →" Button',
            description: 'The button on the right also opens the full breakdown. Click it, or click anywhere on the row — both work.',
            side: 'left', align: 'center',
          },
        },
        {
          element: '#dbTableBody .db-row:first-child .db-bias-badge',
          popover: {
            title:       '⚖️ Pair Bias at a Glance',
            description: 'The <strong>Pair Bias</strong> column shows the net COT verdict for the pair after the conviction engine reconciles z-score momentum and COT Index structural context.',
            side: 'top', align: 'center',
          },
        },
      ],
    });

    d.drive();
  }

  /* ── Public API ── */
  window.cotDashboard = { openDetail: _openDetail, closeDetail: _closeDetail, startTour: _startTour };

})();