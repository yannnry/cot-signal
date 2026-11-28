/* ============================================================
   ui.js — Page chrome: navbar scroll and legend modal
   Depends on: utils.js, analysis.js, render.js (all loaded first).
   ============================================================ */

'use strict';

/* ── App entry point ──
   Data loading lives in data-loader.js; the pair table in dashboard.js. */
document.addEventListener('DOMContentLoaded', () => {
  _initNavbarScroll();
  _initFloatNav();
});

/* ============================================================
   NAVBAR SCROLL — hide on scroll down, reveal on scroll up
   ============================================================ */

function _initNavbarScroll() {
  const nav = document.getElementById('navbar');
  if (!nav) return;

  let lastY = window.scrollY;
  let ticking = false;

  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (y > lastY && y > 80) nav.classList.add('nav-hidden');
      else nav.classList.remove('nav-hidden');
      lastY = y;
      ticking = false;
    });
  });
}

/* ============================================================
   FLOATING SIDE NAV — Legend button only
   ============================================================ */

function _initFloatNav() {
  const legendOverlay = document.getElementById('legendOverlay');
  const legendClose   = document.getElementById('legendCloseBtn');
  const legendBtn     = document.getElementById('floatLegendBtn');

  function openLegend()  { legendOverlay?.classList.add('open');    document.body.style.overflow = 'hidden'; }
  function closeLegend() { legendOverlay?.classList.remove('open'); document.body.style.overflow = ''; }

  legendBtn?.addEventListener('click', openLegend);
  legendClose?.addEventListener('click', closeLegend);
  legendOverlay?.addEventListener('click', (e) => { if (e.target === legendOverlay) closeLegend(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && legendOverlay?.classList.contains('open')) closeLegend();
  });
}
