/* fetcher/build.js — Turns validated records into the files the page reads. Pure functions.
   Report dates are plain 'YYYY-MM-DD' strings; date maths uses UTC midnight only. */
'use strict';

const DAY = 86_400_000;
const ms = (d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const plain = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => plain(ms(d) + n * DAY);
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);

/* One record per Monday–Sunday week. If the CFTC starts publishing twice a week,
   the Tuesday as-of report is kept; if a week has no Tuesday report, its latest one. */
function toWeekly(records) {
  const byWeek = new Map();
  for (const r of records) {
    const dow = new Date(ms(r.date)).getUTCDay();          // 0 = Sun
    const monday = addDays(r.date, -((dow + 6) % 7));
    const cur = byWeek.get(monday);
    const isTue = dow === 2;
    const curTue = cur && new Date(ms(cur.date)).getUTCDay() === 2;
    if (!cur || (isTue && !curTue) || (!curTue && !isTue && r.date > cur.date)) byWeek.set(monday, r);
  }
  return [...byWeek.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* Row as stored in cot.json (createdUtc and code dropped) */
function toRow(r) {
  return {
    date: r.date, nc_long: r.nc_long, nc_short: r.nc_short, nc_spread: r.nc_spread,
    c_long: r.c_long, c_short: r.c_short, tot_long: r.tot_long, tot_short: r.tot_short, oi: r.oi ?? null,
  };
}

/* The exact shape the old Excel importer produced, so the engine is fed the same way. */
function engineInput(weekly) {
  const last3 = weekly.slice(-3).map((w) => ({ date: w.date, nc_long: w.nc_long, nc_short: w.nc_short, c_long: w.c_long, c_short: w.c_short }));
  const net = weekly.map((w) => w.nc_long - w.nc_short);
  const n26 = net.slice(-26), n52 = net.slice(-52);
  return {
    weeks: last3,
    range: { hi26: Math.max(...n26), lo26: Math.min(...n26), hi52: Math.max(...n52), lo52: Math.min(...n52) },
  };
}

module.exports = { toWeekly, toRow, engineInput, addDays, daysBetween };
