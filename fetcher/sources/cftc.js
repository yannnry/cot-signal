/* fetcher/sources/cftc.js — Source adapter: CFTC Public Reporting API (Socrata).
   Dataset 6dca-aqww = Legacy, Futures Only. Public data, no key needed.
   Optional: set CFTC_APP_TOKEN (in GitHub Secrets) for higher rate limits.

   Adapter interface (all sources):
     latestDates(codes)          → { code: 'YYYY-MM-DD' }      one light request
     history(codes, sinceDate)   → [ record, ... ]             full rows since a date
   record = { code, date, nc_long, nc_short, nc_spread, c_long, c_short,
              tot_long, tot_short, nr_long, nr_short, oi, createdUtc } */
'use strict';
const cfg = require('../config');
const { get } = require('../http');

const name = 'cftc-api';

function _headers() {
  return process.env.CFTC_APP_TOKEN ? { 'X-App-Token': process.env.CFTC_APP_TOKEN } : {};
}

function _inList(codes) {
  return `cftc_contract_market_code in(${codes.map((c) => `'${c}'`).join(',')})`;
}

/* '2026-11-17T00:00:00.000' → '2026-11-17'. Never parsed as a Date. */
function _plain(s) {
  const d = String(s || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`Bad report date from CFTC: ${s}`);
  return d;
}

async function latestDates(codes) {
  const q = new URLSearchParams({
    $select: 'cftc_contract_market_code,max(report_date_as_yyyy_mm_dd)',
    $where:  _inList(codes),
    $group:  'cftc_contract_market_code',
  });
  const rows = await get(`${cfg.cftc.url}?${q}`, { headers: _headers() });
  const out = {};
  for (const r of rows) out[r.cftc_contract_market_code] = _plain(r.max_report_date_as_yyyy_mm_dd);
  return out;
}

const FIELDS = {
  nc_long:   'noncomm_positions_long_all',
  nc_short:  'noncomm_positions_short_all',
  nc_spread: 'noncomm_postions_spread_all',   // CFTC's own spelling
  c_long:    'comm_positions_long_all',
  c_short:   'comm_positions_short_all',
  tot_long:  'tot_rept_positions_long_all',
  tot_short: 'tot_rept_positions_short',
  nr_long:   'nonrept_positions_long_all',
  nr_short:  'nonrept_positions_short_all',
  oi:        'open_interest_all',
};

async function history(codes, sinceDate) {
  const q = new URLSearchParams({
    $select: [':created_at', 'cftc_contract_market_code', 'report_date_as_yyyy_mm_dd', ...Object.values(FIELDS)].join(','),
    $where:  `${_inList(codes)} AND report_date_as_yyyy_mm_dd >= '${sinceDate}T00:00:00.000'`,
    $order:  'report_date_as_yyyy_mm_dd ASC',
    $limit:  '50000',
  });
  const rows = await get(`${cfg.cftc.url}?${q}`, { headers: _headers() });
  return rows.map((r) => {
    const rec = { code: r.cftc_contract_market_code, date: _plain(r.report_date_as_yyyy_mm_dd), createdUtc: r[':created_at'] || null };
    for (const [k, f] of Object.entries(FIELDS)) rec[k] = r[f] === undefined ? undefined : Number(r[f]);
    return rec;
  });
}

module.exports = { name, latestDates, history };
