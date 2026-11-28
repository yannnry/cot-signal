/* fetcher/validate.js — Checks every record before anything is published. Pure functions. */
'use strict';

const NUM_FIELDS = ['nc_long', 'nc_short', 'nc_spread', 'c_long', 'c_short', 'tot_long', 'tot_short'];

/* Returns a list of problems (empty = good). */
function checkRecord(r) {
  const p = [];
  const where = `${r.ccy || r.code} ${r.date}`;
  for (const f of NUM_FIELDS) {
    if (!Number.isInteger(r[f]) || r[f] < 0) p.push(`${where}: ${f} is not a whole number (${r[f]})`);
  }
  if (p.length) return p;
  if (r.nc_long + r.nc_spread + r.c_long !== r.tot_long) {
    p.push(`${where}: total long ${r.tot_long} ≠ NC long ${r.nc_long} + spreads ${r.nc_spread} + Comm long ${r.c_long}`);
  }
  if (r.nc_short + r.nc_spread + r.c_short !== r.tot_short) {
    p.push(`${where}: total short ${r.tot_short} ≠ NC short ${r.nc_short} + spreads ${r.nc_spread} + Comm short ${r.c_short}`);
  }
  if (Number.isInteger(r.oi) && Number.isInteger(r.nr_long) && r.tot_long + r.nr_long !== r.oi) {
    p.push(`${where}: open interest ${r.oi} ≠ total long ${r.tot_long} + non-reportable long ${r.nr_long}`);
  }
  return p;
}

module.exports = { checkRecord };
