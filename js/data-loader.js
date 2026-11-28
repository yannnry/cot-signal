/* ============================================================
   data-loader.js — Loads the stored COT JSON, keeps it current,
   and draws the freshness block.
   Replaces the old Excel import (import.js).
   Requires: freshness.js, render.js (buildFreshnessBlock), dashboard.js
             (listens for 'cotDataImported') loaded first.
   Files read (JSON contract, schema 1):
     data/status.json — small; re-read whenever the tab regains focus
     data/cot.json    — full data; re-read only when status shows a newer report date
     data/schedule.json — optional CFTC release dates (holiday delays); read with status
   Dispatches: 'cotDataImported' with the payload shape import.js used:
     { AUD: { weeks: [3 × {date, nc_long, nc_short, c_long, c_short}],
              range: {hi26, lo26, hi52, lo52} }, ... }
   Report dates stay plain 'YYYY-MM-DD' strings; they are never turned into Date objects.
   ============================================================ */

(function () {
  'use strict';

  const STATUS_URL    = 'data/status.json';
  const DATA_URL      = 'data/cot.json';
  const SCHEDULE_URL  = 'data/schedule.json';
  const CURRENCIES    = ['AUD', 'GBP', 'CAD', 'EUR', 'JPY', 'CHF', 'USD', 'NZD'];
  const RECHECK_MIN_S = 60;   // at most one focus re-check per minute

  let _reportDate = null;     // as-of date of the data on screen
  let _status     = null;     // last status.json read
  let _schedule   = null;     // last schedule.json read (null: use the normal Friday rule)
  let _lastCheck  = 0;
  let _busy       = false;

  /* ── Small DOM helpers ── */

  function _setStatusLine(text, isError) {
    const el = document.getElementById('dataStatus');
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle('data-status-error', !!isError);
  }

  function _setNavState(level) {
    const txt = document.querySelector('#navbar .status-text');
    const dot = document.querySelector('#navbar .status-dot');
    const label = { ok: 'Up to date', late: 'Report late', stale: 'Out of date' }[level] || 'Loading';
    if (txt) txt.textContent = label;
    if (dot) dot.dataset.level = level || '';
  }

  function _renderFreshness() {
    const box = document.getElementById('freshness');
    if (!box || !_reportDate) return;
    const view = buildFreshnessView(_status, _reportDate, Date.now(), _schedule);
    box.innerHTML = buildFreshnessBlock(view);
    box.hidden = false;
    _setNavState(view.level);
  }

  /* ── Data ── */

  async function _getJson(url) {
    const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status}).`);
    return res.json();
  }

  /* Pull the engine input out of cot.json.
     Returns a fresh copy: analyzeCurrency() writes into week objects. */
  function _toEngineInput(json) {
    if (!json || json.schema !== 1 || !json.currencies || !isPlainDate(json.reportDate)) {
      throw new Error('Unexpected data format (schema 1 expected).');
    }
    const out = {};
    for (const code of CURRENCIES) {
      const ei = json.currencies[code]?.engineInput;
      if (!ei || !Array.isArray(ei.weeks) || ei.weeks.length !== 3 || !ei.range) {
        throw new Error(`Missing or incomplete data for ${code}.`);
      }
      if (ei.weeks[2].date !== json.reportDate) {
        throw new Error(`${code} latest week (${ei.weeks[2].date}) does not match the report date (${json.reportDate}).`);
      }
      out[code] = JSON.parse(JSON.stringify({ weeks: ei.weeks, range: ei.range }));
    }
    return out;
  }

  async function _loadData() {
    const json   = await _getJson(DATA_URL);
    const detail = _toEngineInput(json);
    _reportDate  = json.reportDate;
    document.dispatchEvent(new CustomEvent('cotDataImported', { detail }));
  }

  /* status.json is optional for display: without it the block still shows the
     as-of date and scheduled release time, and the updater banner explains. */
  async function _loadStatus() {
    try { _status = await _getJson(STATUS_URL); }
    catch (err) { console.warn('[data-loader] status.json:', err.message); _status = null; }
    /* Optional too: without it, a holiday delay is allowed for instead of shown as late. */
    try { _schedule = await _getJson(SCHEDULE_URL); }
    catch (err) { console.warn('[data-loader] schedule.json:', err.message); _schedule = null; }
  }

  async function _initialLoad() {
    _busy = true;
    _setStatusLine('Loading the latest COT report…', false);
    try {
      await _loadStatus();
      await _loadData();
      _setStatusLine('', false);
      _renderFreshness();
    } catch (err) {
      const hint = location.protocol === 'file:'
        ? ' Open the page through VS Code Live Server, not by double-clicking the file.'
        : '';
      _setStatusLine(`Data could not be loaded: ${err.message}${hint}`, true);
      _setNavState('stale');
      console.error('[data-loader]', err);
    } finally {
      _busy = false;
      _lastCheck = Date.now();
    }
  }

  /* On focus: re-read status; fetch cot.json only if the report date moved.
     If the new data fails, the old data stays on screen and a message says so. */
  async function _recheck() {
    if (_busy || document.visibilityState === 'hidden') return;
    if (!_reportDate) { _initialLoad(); return; }
    if (Date.now() - _lastCheck < RECHECK_MIN_S * 1000) { _renderFreshness(); return; }
    _busy = true;
    try {
      await _loadStatus();
      if (_status && isPlainDate(_status.reportDate) && _status.reportDate > _reportDate) {
        try {
          await _loadData();
          _setStatusLine('', false);
        } catch (err) {
          _setStatusLine(`A newer report (${_status.reportDate}) was found but could not be loaded: ${err.message} Showing the previous report.`, true);
          console.error('[data-loader]', err);
        }
      }
      _renderFreshness();
    } finally {
      _busy = false;
      _lastCheck = Date.now();
    }
  }

  document.addEventListener('DOMContentLoaded', _initialLoad);
  document.addEventListener('visibilitychange', _recheck);
  window.addEventListener('focus', _recheck);
})();
