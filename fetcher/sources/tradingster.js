/* fetcher/sources/tradingster.js — Cross-check adapter: Tradingster legacy futures pages.
   Used ONLY to compare the latest week with the CFTC. Never used to publish.
   robots.txt (checked 27 Nov 2026) allows all paths. One page per currency,
   with a pause between requests, and only when a new report has been found.

   The page layout is not under our control. The reader below strips the HTML to text,
   takes the "As of YYYY-MM-DD" date, then finds "Open Interest: N" after the
   "Non-Reportable" heading and reads the nine numbers that follow it (NC long, short,
   spreads; Comm long, short; Total long, short; Non-reportable long, short).
   Anchoring on "Open Interest" skips the contract-size line before it, e.g.
   "(CONTRACTS OF EUR 125,000)" or "(U.S. DOLLAR INDEX X $1000)" (checked 28 Nov 2026).
   It then checks that the totals add up and that each side equals the open interest.
   If they do not, the page is reported as unreadable instead of guessed at. */
'use strict';
const cfg = require('../config');
const { get, sleep } = require('../http');

const name = 'tradingster';

function _text(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

function parsePage(html, code) {
  const text = _text(html);
  const dm = text.match(/As of\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
  if (!dm) throw new Error(`${code}: "As of" date not found`);
  const at = text.search(/Non-?Reportable/i);
  if (at < 0) throw new Error(`${code}: "Non-Reportable" heading not found`);
  const om = text.slice(at).match(/Open Interest\s*:?\s*(\d[\d,]*)/i);
  if (!om) throw new Error(`${code}: "Open Interest" not found after the heading`);
  const open_interest = Number(om[1].replace(/,/g, ''));
  const after = text.slice(at + om.index + om[0].length);
  const nums = (after.match(/-?\d[\d,]*/g) || []).map((s) => Number(s.replace(/,/g, ''))).slice(0, 9);
  if (nums.length < 9) throw new Error(`${code}: fewer than 9 numbers after "Open Interest"`);
  const [nc_long, nc_short, nc_spread, c_long, c_short, tot_long, tot_short, nr_long, nr_short] = nums;
  if (nc_long + nc_spread + c_long !== tot_long || nc_short + nc_spread + c_short !== tot_short ||
      tot_long + nr_long !== open_interest || tot_short + nr_short !== open_interest) {
    throw new Error(`${code}: numbers read from the page do not add up; layout may have changed`);
  }
  return { code, date: dm[1], nc_long, nc_short, nc_spread, c_long, c_short, tot_long, tot_short };
}

async function latest(codes) {
  const out = {};
  for (let i = 0; i < codes.length; i++) {
    if (i) await sleep(cfg.tradingsterPauseMs);
    const code = codes[i];
    try { out[code] = parsePage(await get(cfg.tradingster.url(code), { as: 'text' }), code); }
    catch (err) { out[code] = { error: err.message }; }
  }
  return out;
}

module.exports = { name, latest, parsePage };
