/* fetcher/run.js — The COT updater. Run by the schedule (GitHub Actions) or by hand.

   node fetcher/run.js                  normal run: check for a newer report, publish if found
   node fetcher/run.js --crosscheck     also compare the latest week with Tradingster
   node fetcher/run.js --force          rebuild from the source even if the date is not newer
   Test-only options: --source=fixture --fixture=<file> --out=<folder> --now=<ISO time>
                     --schedule-fixture=<html file>  (with --source=fixture the live schedule is not read)

   Writes (in --out, default ./data):
     status.json   — every run (last check time, result, warnings, errors)
     cot.json      — only when a newer report passes every check
     schedule.json — CFTC release dates, refreshed at most once per cfg.scheduleMaxAgeHrs;
                     a failed read keeps the old file and never fails the run
   Exit code 1 when the run failed, so the schedule shows a red ❌ and GitHub e-mails you. */
'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { checkRecord } = require('./validate');
const { toWeekly, toRow, engineInput, addDays, daysBetween } = require('./build');

/* ── Options ── */
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v === undefined ? true : v];
}));
const OUT = path.resolve(args.out || path.join(__dirname, '..', 'data'));
const NOW = args.now ? new Date(args.now) : new Date();
const nowIso = NOW.toISOString().replace(/\.\d{3}Z$/, 'Z');

const source = args.source === 'fixture'
  ? require('./sources/fixture').make(path.resolve(args.fixture))
  : require('./sources/cftc');

const CODES = Object.values(cfg.currencies);
const byCode = Object.fromEntries(Object.entries(cfg.currencies).map(([ccy, code]) => [code, ccy]));

/* ── Files ── */
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8')); } catch { return null; }
}
function writeJson(file, obj, pretty) {
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = path.join(OUT, `.${file}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(obj, null, pretty ? 1 : 0) + '\n');
  fs.renameSync(tmp, path.join(OUT, file));       // replace in one step: never a half-written file
}

const prevStatus = readJson('status.json');
const prevCot    = readJson('cot.json');
const isSample   = !prevCot || prevCot.sampleOf || prevStatus?.source === 'sample';
const storedDate = isSample ? null : prevCot.reportDate;
const storedRaw  = isSample ? null : (prevStatus?.latestRawDate || storedDate);

/* Status carried over from the last good report, updated by this run */
function baseStatus() {
  const keep = isSample ? {} : prevStatus || {};
  return {
    schema: 1,
    source: source.name,
    reportDate: storedDate,
    latestRawDate: storedRaw,
    releasedUtc: keep.releasedUtc ?? null,
    releasedBasis: keep.releasedBasis ?? null,
    lastCheckUtc: nowIso,
    lastChangeUtc: keep.lastChangeUtc ?? null,
    result: 'no_change',
    note: null,
    error: null,
    warnings: keep.warnings ?? [],
    crossCheck: keep.crossCheck ?? null,
  };
}

function log(msg) { console.log(`[cot] ${msg}`); }

/* ── Release schedule (separate from the COT data; problems here never fail the run) ── */
async function updateSchedule() {
  const prev = readJson('schedule.json');
  const fixture = args['schedule-fixture'];
  if (!fixture && args.source === 'fixture') return;
  const ageHrs = prev && Date.parse(prev.fetchedUtc) ? (NOW.getTime() - Date.parse(prev.fetchedUtc)) / 3_600_000 : Infinity;
  if (!fixture && !args.force && ageHrs < cfg.scheduleMaxAgeHrs) return;
  try {
    const sched = require('./sources/cftc-schedule');
    const { years, rejected } = fixture
      ? sched.parsePage(fs.readFileSync(path.resolve(fixture), 'utf8'))
      : await sched.fetchSchedule();
    /* Keep earlier years the page no longer lists (last year's dates still matter in January) */
    const keepFrom = NOW.getUTCFullYear() - 1;
    const merged = {};
    for (const r of Array.isArray(prev?.releases) ? prev.releases : []) {
      const y = Number(String(r.date).slice(0, 4));
      if (y >= keepFrom && !years[y]) (merged[y] ||= []).push(r);
    }
    Object.assign(merged, years);
    const releases = Object.keys(merged).sort().flatMap((y) => merged[y]);
    writeJson('schedule.json', {
      schema: 1,
      source: 'cftc-release-schedule',
      fetchedUtc: nowIso,
      releaseTime: { hour: 15, minute: 30, tz: 'America/New_York' },
      coversThrough: releases[releases.length - 1].date,
      releases,
    }, true);
    console.log(`[schedule] ${releases.length} release dates through ${releases[releases.length - 1].date}` +
      (rejected.length ? `; ignored: ${rejected.join('; ')}` : ''));
  } catch (err) {
    console.log(`[schedule] could not read the CFTC release schedule (${err.message}); ${prev ? 'kept the previous one' : 'none saved yet'}.`);
  }
}

async function main() {
  await updateSchedule();
  const status = baseStatus();
  let stage = 'detect';
  try {
    /* 1. One light request: newest report date per currency */
    const latest = await source.latestDates(CODES);
    const dates = CODES.map((c) => latest[c] || 'missing');
    const uniq = [...new Set(dates)];
    log(`newest dates: ${CODES.map((c, i) => `${byCode[c]} ${dates[i]}`).join(', ')}`);

    if (uniq.length !== 1 || uniq[0] === 'missing') {
      status.note = `Waiting: the 8 currencies do not share one report date yet (${CODES.map((c, i) => `${byCode[c]} ${dates[i]}`).join(', ')}).`;
      log(status.note);
      writeJson('status.json', status, true);
      return 0;
    }
    const newestRaw = uniq[0];
    if (!args.force && storedRaw && newestRaw <= storedRaw) {
      log(`no newer report (stored ${storedRaw}).`);
      writeJson('status.json', status, true);
      return 0;
    }

    /* 2. Full history for all 8 */
    stage = 'fetch';
    const since = addDays(newestRaw, -cfg.historyDays);
    const records = await source.history(CODES, since);
    for (const r of records) r.ccy = byCode[r.code];
    log(`fetched ${records.length} rows since ${since}`);

    /* 3. Check every row */
    stage = 'validate';
    const problems = records.flatMap(checkRecord);
    if (problems.length) throw new Error(`${problems.length} row(s) failed checks. First: ${problems[0]}`);

    /* 4. Weekly series per currency */
    stage = 'build';
    const currencies = {};
    const warnings = [];
    let reportDate = null;
    for (const [ccy, code] of Object.entries(cfg.currencies)) {
      const weekly = toWeekly(records.filter((r) => r.code === code));
      if (weekly.length < cfg.minWeeks) throw new Error(`${ccy}: only ${weekly.length} weekly rows (need ${cfg.minWeeks}).`);
      const last = weekly[weekly.length - 1].date;
      if (reportDate === null) reportDate = last;
      if (last !== reportDate) throw new Error(`${ccy} latest weekly date ${last} differs from ${reportDate}.`);
      const gap = daysBetween(weekly[weekly.length - 2].date, last);
      if (gap !== 7 && !warnings.some((w) => w.startsWith('This report is'))) {
        warnings.push(`This report is ${gap} days after the previous one (normally 7).`);
      }
      currencies[ccy] = { code, weekly: weekly.map(toRow), engineInput: engineInput(weekly) };
    }

    if (!args.force && storedDate && reportDate <= storedDate) {
      status.latestRawDate = newestRaw;
      status.note = `A mid-week report (${newestRaw}) was found; the weekly series still ends ${storedDate}.`;
      log(status.note);
      writeJson('status.json', status, true);
      return 0;
    }

    /* 5. Release time: the CFTC's own creation time for the newest rows, if sensible */
    const created = records.filter((r) => r.date === newestRaw && r.createdUtc).map((r) => Date.parse(r.createdUtc)).filter((t) => !isNaN(t));
    const createdMs = created.length ? Math.max(...created) : NaN;
    const sensible = createdMs > Date.parse(`${newestRaw}T00:00:00Z`) && createdMs <= NOW.getTime() + 60_000;
    const releasedUtc = sensible ? new Date(createdMs).toISOString().replace(/\.\d{3}Z$/, 'Z') : nowIso;

    /* 6. Optional cross-check of the latest week */
    let crossCheck = null;
    if (args.crosscheck) {
      stage = 'crosscheck';
      crossCheck = await crossCheckLatest(records.filter((r) => r.date === newestRaw));
      if (!crossCheck.match) warnings.push(`Cross-check with Tradingster: ${crossCheck.summary}`);
    }

    /* 7. Publish: data first, then status */
    stage = 'write';
    writeJson('cot.json', { schema: 1, reportDate, generatedUtc: nowIso, source: source.name, currencies }, false);
    Object.assign(status, {
      reportDate, latestRawDate: newestRaw, releasedUtc,
      releasedBasis: sensible ? 'source' : 'detected',
      lastChangeUtc: nowIso, result: 'ok', note: null, warnings, crossCheck,
    });
    writeJson('status.json', status, true);
    log(`published ${reportDate} (released ${releasedUtc}, ${status.releasedBasis}). Warnings: ${warnings.length ? warnings.join(' | ') : 'none'}`);
    return 0;
  } catch (err) {
    status.result = 'error';
    status.error = { stage, message: err.message, atUtc: nowIso };
    writeJson('status.json', status, true);      // cot.json untouched: last good data stays
    console.error(`[cot] FAILED at ${stage}: ${err.message}`);
    return 1;
  }
}

async function crossCheckLatest(cftcRows) {
  const ts = require('./sources/tradingster');
  const got = await ts.latest(CODES);
  const mismatches = [];
  const FIELDS = ['nc_long', 'nc_short', 'nc_spread', 'c_long', 'c_short'];
  for (const r of cftcRows) {
    const t = got[r.code];
    const ccy = byCode[r.code];
    if (!t || t.error) { mismatches.push(`${ccy}: ${t ? t.error : 'no data'}`); continue; }
    if (t.date !== r.date) { mismatches.push(`${ccy}: Tradingster shows ${t.date}, CFTC ${r.date}`); continue; }
    const diff = FIELDS.filter((f) => t[f] !== r[f]);
    if (diff.length) mismatches.push(`${ccy}: ${diff.map((f) => `${f} ${t[f]} vs ${r[f]}`).join(', ')}`);
  }
  return {
    source: 'tradingster',
    reportDate: cftcRows[0]?.date ?? null,
    match: mismatches.length === 0,
    summary: mismatches.length ? mismatches.join('; ') : 'all 8 currencies match',
    checkedUtc: nowIso,
  };
}

main().then((code) => process.exit(code));
