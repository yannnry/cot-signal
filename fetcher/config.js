/* fetcher/config.js — Settings for the COT updater (Node 20+, no packages needed). */
'use strict';

module.exports = {
  /* The 8 currencies and their CFTC contract codes (Legacy report, Futures Only). */
  currencies: {
    AUD: '232741', GBP: '096742', CAD: '090741', EUR: '099741',
    JPY: '097741', CHF: '092741', USD: '098662', NZD: '112741',
  },

  /* How much history to keep and publish. The engine needs 52 weekly rows. */
  historyDays:   735,     // about 105 weeks
  minWeeks:      52,

  /* Sent with every request so site owners can see who is asking. */
  userAgent: 'COT-Signal/1.0 (personal, non-commercial COT dashboard; weekly polling)',

  requestTimeoutMs: 30_000,
  retries:          2,
  tradingsterPauseMs: 1500,   // pause between Tradingster page requests

  cftc: {
    url: 'https://publicreporting.cftc.gov/resource/6dca-aqww.json',   // Legacy - Futures Only
  },
  tradingster: {
    url: (code) => `https://www.tradingster.com/cot/legacy-futures/${code}`,
  },
  /* Official release dates (holiday delays). Read at most once per scheduleMaxAgeHrs. */
  cftcSchedule: {
    url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm',
  },
  scheduleMaxAgeHrs: 20,
};
