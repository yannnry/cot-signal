/* fetcher/sources/fixture.js — Offline test adapter. Reads a JSON file shaped
   { "records": [ record, ... ] } (see cftc.js for the record shape).
   Used only by the test runs; never by the scheduled job. */
'use strict';
const fs = require('fs');

function make(file) {
  const all = () => JSON.parse(fs.readFileSync(file, 'utf8')).records;
  return {
    name: 'fixture',
    async latestDates(codes) {
      const out = {};
      for (const r of all()) if (codes.includes(r.code) && (!out[r.code] || r.date > out[r.code])) out[r.code] = r.date;
      return out;
    },
    async history(codes, since) {
      return all().filter((r) => codes.includes(r.code) && r.date >= since).sort((a, b) => (a.date < b.date ? -1 : 1));
    },
  };
}

module.exports = { make };
