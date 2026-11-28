/* fetcher/http.js — GET with timeout, retries and a clear User-Agent. */
'use strict';
const cfg = require('./config');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, { headers = {}, as = 'json' } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= cfg.retries; attempt++) {
    if (attempt) await sleep(2000 * attempt);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), cfg.requestTimeoutMs);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': cfg.userAgent, ...headers }, signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      return as === 'text' ? await res.text() : await res.json();
    } catch (err) {
      lastErr = err.name === 'AbortError' ? new Error(`Timed out after ${cfg.requestTimeoutMs / 1000}s: ${new URL(url).host}`) : err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

module.exports = { get, sleep };
