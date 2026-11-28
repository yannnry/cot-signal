/* fetcher/sources/cftc-schedule.js — Reads the CFTC's official COT release schedule.
   Page: "Release Schedule" under Commitments of Traders (one table per year, rows of
   "Month | day day day …", a * after a day means "delayed for a federal holiday").
   Checked 28 Nov 2026: one table, headed "2026 Release Schedule".

   Used only to tell the page WHEN the next report is due, so a holiday delay is not
   shown as "late". Never used for the COT numbers themselves.

   The page is not under our control, so every year read must pass strict checks
   (12 months, 45–56 dates, all weekdays, in order, 3–11 days apart). A year that fails
   is rejected as a whole; if no year passes, the read fails and the caller keeps the
   schedule it already had. */
'use strict';
const cfg = require('../config');
const { get } = require('../http');

const name = 'cftc-schedule';

const _MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
  'august', 'september', 'october', 'november', 'december'];
const _DAY_MS = 86_400_000;

function _cellText(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function _pad(n) { return String(n).padStart(2, '0'); }

/* One year's table → [{ date: 'YYYY-MM-DD', delayed: bool }, …]. Throws if anything looks off. */
function _parseYear(year, tableHtml) {
  const rows = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const seenMonths = new Set();
  const out = [];
  for (const row of rows) {
    const cells = (row.match(/<td[\s\S]*?<\/td>/gi) || []).map(_cellText);
    if (!cells.length) continue;
    const month = _MONTHS.indexOf(cells[0].toLowerCase());
    if (month < 0) {
      if (/^month$/i.test(cells[0])) continue;                    // header row
      throw new Error(`${year}: unexpected row "${cells[0]}"`);
    }
    if (seenMonths.has(month)) throw new Error(`${year}: ${cells[0]} listed twice`);
    seenMonths.add(month);
    for (const c of cells.slice(1)) {
      if (!c) continue;
      const m = c.match(/^(\d{1,2})\s*(\*?)$/);
      if (!m) throw new Error(`${year} ${cells[0]}: unexpected value "${c}"`);
      const day = Number(m[1]);
      const ms = Date.UTC(year, month, day);
      const d = new Date(ms);
      if (d.getUTCMonth() !== month || d.getUTCDate() !== day) throw new Error(`${year} ${cells[0]} ${day}: not a real date`);
      const dow = d.getUTCDay();
      if (dow === 0 || dow === 6) throw new Error(`${year}-${_pad(month + 1)}-${_pad(day)}: falls on a weekend`);
      out.push({ date: `${year}-${_pad(month + 1)}-${_pad(day)}`, delayed: m[2] === '*' });
    }
  }
  if (seenMonths.size !== 12) throw new Error(`${year}: ${seenMonths.size} months found (need 12)`);
  if (out.length < 45 || out.length > 56) throw new Error(`${year}: ${out.length} dates (expected 45–56)`);
  for (let i = 1; i < out.length; i++) {
    const gap = (Date.parse(out[i].date) - Date.parse(out[i - 1].date)) / _DAY_MS;
    if (gap < 3 || gap > 11) throw new Error(`${year}: ${out[i - 1].date} → ${out[i].date} is ${gap} days apart`);
  }
  return out;
}

/* Whole page → { years: { '2026': [...] }, rejected: ['reason', …] }. Throws if no year is usable. */
function parsePage(html) {
  const years = {};
  const rejected = [];
  const re = /(\d{4})\s+Release Schedule/gi;
  let m;
  while ((m = re.exec(html))) {
    const year = Number(m[1]);
    const start = html.indexOf('<table', m.index);
    const end = start < 0 ? -1 : html.indexOf('</table>', start);
    if (start < 0 || end < 0) { rejected.push(`${year}: no table after the heading`); continue; }
    try { years[year] = _parseYear(year, html.slice(start, end)); }
    catch (err) { rejected.push(err.message); }
  }
  if (!Object.keys(years).length) {
    throw new Error(`no usable release schedule found${rejected.length ? ` (${rejected.join('; ')})` : ''}`);
  }
  return { years, rejected };
}

async function fetchSchedule() {
  return parsePage(await get(cfg.cftcSchedule.url, { as: 'text' }));
}

module.exports = { name, parsePage, fetchSchedule };
