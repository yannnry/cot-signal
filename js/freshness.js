/* ============================================================
   freshness.js — Pure date/time rules for the freshness block
   No DOM access. Depends on nothing (uses the browser's Intl API).

   Two kinds of values, never mixed:
   - Report dates: plain calendar strings 'YYYY-MM-DD'. All arithmetic on them
     goes through UTC-midnight numbers, so the viewer's time zone cannot shift them.
   - Instants (release time, last check): ISO UTC strings, e.g. '2026-11-20T20:30:00Z'.
   ============================================================ */

'use strict';

const FRESH_CFG = {
  displayTz:      'Asia/Manila',
  releaseTz:      'America/New_York',
  releaseHour:    15,          // CFTC normal release: 3:30 pm US Eastern
  releaseMinute:  30,
  releaseDayLag:  3,           // Tuesday as-of date → Friday release
  lateAfterHours: 6,           // amber banner this long after the expected release
  staleAfterDays: 4,           // red banner this long after the expected release
  checkMaxAgeHrs: 26,          // red banner if the updater has not checked for this long
  holidayGraceHrs: 72,         // no official date known: allow a possible holiday delay (Fri → Mon)
  maxScheduleGapDays: 8,       // a scheduled date further than this past the normal one is not trusted
};

const _DAY_MS = 86_400_000;
const _WD  = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const _MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ── Plain calendar dates ── */

function isPlainDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function _plainToUtcMs(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function _utcMsToPlain(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function addDaysPlain(s, n) {
  return _utcMsToPlain(_plainToUtcMs(s) + n * _DAY_MS);
}

function daysBetweenPlain(a, b) {
  return Math.round((_plainToUtcMs(b) - _plainToUtcMs(a)) / _DAY_MS);
}

/* 'Tue 17 Nov 2026' */
function formatPlainDate(s) {
  const d = new Date(_plainToUtcMs(s));
  return `${_WD[d.getUTCDay()]} ${d.getUTCDate()} ${_MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/* ── Instants in a named time zone ── */

function _zoneParts(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') };
}

/* Calendar date of an instant in a zone, as 'YYYY-MM-DD' */
function plainDateInZone(ms, tz) {
  const p = _zoneParts(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/* Wall-clock time in a zone → UTC milliseconds (handles daylight saving) */
function zonedTimeToUtcMs(plainDate, hour, minute, tz) {
  const [y, m, d] = plainDate.split('-').map(Number);
  const target = Date.UTC(y, m - 1, d, hour, minute);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = _zoneParts(guess, tz);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    guess += target - shown;
  }
  return guess;
}

/* 'Sat 21 Nov, 4:30 am' */
function formatInstant(ms, tz) {
  const p = _zoneParts(ms, tz);
  const wd = _WD[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  const ampm = p.h < 12 ? 'am' : 'pm';
  return `${wd} ${p.d} ${_MON[p.m - 1]}, ${h12}:${String(p.min).padStart(2, '0')} ${ampm}`;
}

/* ── Release and weekend rules ── */

/* Normal CFTC release instant for a Tuesday as-of date: the Friday after, 3:30 pm ET */
function scheduledReleaseMs(reportDate) {
  return zonedTimeToUtcMs(addDaysPlain(reportDate, FRESH_CFG.releaseDayLag),
    FRESH_CFG.releaseHour, FRESH_CFG.releaseMinute, FRESH_CFG.releaseTz);
}

/* When the report after `reportDate` is due.
   schedule: contents of data/schedule.json (may be null). Uses the CFTC's official date when
   the schedule covers it; otherwise the normal Friday rule, marked 'normal' so the caller
   allows for a possible holiday delay.
   Returns { ms, basis: 'schedule' | 'normal', delayed } — delayed: official date is not the usual Friday. */
function nextReleaseInfo(reportDate, schedule) {
  const normalDate = addDaysPlain(reportDate, 7 + FRESH_CFG.releaseDayLag);
  const earliest = addDaysPlain(reportDate, 8);       // the next as-of Tuesday has to be over first
  const rel = schedule && schedule.schema === 1 && Array.isArray(schedule.releases) ? schedule.releases : null;
  if (rel && isPlainDate(schedule.coversThrough) && schedule.coversThrough >= earliest) {
    const hit = rel.find((r) => r && isPlainDate(r.date) && r.date >= earliest);
    if (hit && daysBetweenPlain(normalDate, hit.date) <= FRESH_CFG.maxScheduleGapDays) {
      return {
        ms: zonedTimeToUtcMs(hit.date, FRESH_CFG.releaseHour, FRESH_CFG.releaseMinute, FRESH_CFG.releaseTz),
        basis: 'schedule',
        delayed: hit.date !== normalDate,
      };
    }
  }
  return { ms: scheduledReleaseMs(addDaysPlain(reportDate, 7)), basis: 'normal', delayed: false };
}

/* Weekend rule: the first Saturday on or after the release date in Manila.
   Fri 3:30 pm ET → Sat early morning Manila → that same weekend.
   A Monday ET release (Tue in Manila) → the following weekend. */
function weekendForRelease(releaseMs) {
  const local = plainDateInZone(releaseMs, FRESH_CFG.displayTz);
  const dow = new Date(_plainToUtcMs(local)).getUTCDay();
  const sat = addDaysPlain(local, (6 - dow + 7) % 7);
  return { sat, sun: addDaysPlain(sat, 1) };
}

/* 'Sat 21 – Sun 22 Nov 2026' / 'Sat 31 Oct – Sun 1 Nov 2026' / across a year end, both years */
function formatWeekend({ sat, sun }) {
  const a = new Date(_plainToUtcMs(sat));
  const b = new Date(_plainToUtcMs(sun));
  const sameYear  = a.getUTCFullYear() === b.getUTCFullYear();
  const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
  const left = sameMonth ? `Sat ${a.getUTCDate()}`
             : sameYear  ? `Sat ${a.getUTCDate()} ${_MON[a.getUTCMonth()]}`
             : `Sat ${a.getUTCDate()} ${_MON[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  return `${left} – Sun ${b.getUTCDate()} ${_MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

/* ── The whole view model for the freshness block ──
   status: contents of data/status.json (may be null)
   reportDate: as-of date of the data actually on screen (from cot.json)
   nowMs: current time (passed in, so this stays testable)
   schedule: data/schedule.json (optional; without it the normal Friday rule is used) */
function buildFreshnessView(status, reportDate, nowMs, schedule) {
  const st = status || {};
  const tz = FRESH_CFG.displayTz;
  const etz = FRESH_CFG.releaseTz;

  /* Release time: the source's real time if we have it and it is for this report */
  const hasReal = st.reportDate === reportDate && typeof st.releasedUtc === 'string' && !isNaN(Date.parse(st.releasedUtc));
  const releaseMs = hasReal ? Date.parse(st.releasedUtc) : scheduledReleaseMs(reportDate);

  const checkMs = typeof st.lastCheckUtc === 'string' && !isNaN(Date.parse(st.lastCheckUtc)) ? Date.parse(st.lastCheckUtc) : null;

  const next = nextReleaseInfo(reportDate, schedule);
  const nextDueMs = next.ms;
  const hoursPastDue = (nowMs - nextDueMs) / 3_600_000;
  /* Without an official date, a holiday may have moved the release: wait longer before "late" */
  const lateAfter = FRESH_CFG.lateAfterHours + (next.basis === 'normal' ? FRESH_CFG.holidayGraceHrs : 0);

  const banners = [];
  let level = 'ok';

  if (hoursPastDue > FRESH_CFG.staleAfterDays * 24) {
    level = 'stale';
    banners.push({ level: 'stale', text:
      `This data is older than expected. Last good report: ${formatPlainDate(reportDate)}. ` +
      `The next report was due ${formatInstant(nextDueMs, tz)} (Manila).` });
  } else if (hoursPastDue > lateAfter) {
    level = 'late';
    banners.push({ level: 'late', text: next.basis === 'schedule'
      ? `The next report is late. The CFTC scheduled it for ${formatInstant(nextDueMs, tz)} (Manila). ` +
        `You are seeing the last good report: ${formatPlainDate(reportDate)}.`
      : `The next report is late. It was normally due ${formatInstant(nextDueMs, tz)} (Manila). ` +
        `You are seeing the last good report: ${formatPlainDate(reportDate)}.` });
  } else if (next.basis === 'normal' && hoursPastDue > FRESH_CFG.lateAfterHours) {
    banners.push({ level: 'info', text:
      `The next report would normally be out by now (${formatInstant(nextDueMs, tz)}, Manila). ` +
      `US federal holidays can delay it by a day or two. You are seeing the last report: ${formatPlainDate(reportDate)}.` });
  } else if (next.basis === 'schedule' && next.delayed && hoursPastDue <= 0) {
    banners.push({ level: 'info', text:
      `Next report: ${formatInstant(nextDueMs, tz)} (Manila). The CFTC moved it because of a US federal holiday.` });
  }

  /* status.json announces a newer report than the one on screen (its file failed to load) */
  if (isPlainDate(st.reportDate) && st.reportDate > reportDate) {
    level = 'stale';
    banners.push({ level: 'stale', text:
      `A newer report (as of ${formatPlainDate(st.reportDate)}) exists but could not be loaded. ` +
      `Showing the last good report: ${formatPlainDate(reportDate)}.` });
  }

  if (st.source !== 'sample') {
    if (checkMs === null || (nowMs - checkMs) / 3_600_000 > FRESH_CFG.checkMaxAgeHrs) {
      level = 'stale';
      banners.push({ level: 'stale', text: checkMs === null
        ? 'The updater has not recorded any check for new data. The data shown may be out of date.'
        : `The updater has not checked for new data since ${formatInstant(checkMs, tz)} (Manila). The data shown may be out of date.` });
    }
    if (st.result === 'error') {
      level = 'stale';
      const msg = st.error && st.error.message ? ` (${st.error.message})` : '';
      banners.push({ level: 'stale', text: `The last update attempt failed${msg}. Showing the last good report: ${formatPlainDate(reportDate)}.` });
    }
  } else {
    banners.push({ level: 'info', text: 'Sample data from the spreadsheet. Automatic updates are not connected yet.' });
  }

  if (typeof st.note === 'string' && st.note) banners.push({ level: 'info', text: st.note });

  (Array.isArray(st.warnings) ? st.warnings : []).forEach((w) => {
    if (typeof w === 'string' && w) banners.push({ level: 'late', text: `Note: ${w}` });
  });

  return {
    level,
    weekendLabel:   `Prepared for the weekend of ${formatWeekend(weekendForRelease(releaseMs))}`,
    asOf:           formatPlainDate(reportDate),
    published:      formatInstant(releaseMs, tz),
    publishedEt:    formatInstant(releaseMs, etz),
    publishedBasis: !hasReal ? 'scheduled' : st.releasedBasis === 'detected' ? 'detected' : 'actual',
    checked:        checkMs === null ? null : formatInstant(checkMs, tz),
    checkedEt:      checkMs === null ? null : formatInstant(checkMs, etz),
    banners,
  };
}
