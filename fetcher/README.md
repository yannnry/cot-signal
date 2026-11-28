# COT updater (fetcher)

Checks the CFTC for a new Commitments of Traders report and writes `data/cot.json` and `data/status.json`.
Runs by itself on GitHub (see `.github/workflows/update-cot.yml`). Node 20 or newer; no packages to install.

| Command | What it does |
|---|---|
| `node fetcher/run.js` | Normal run: one small request; downloads and publishes only if a newer report exists |
| `node fetcher/run.js --crosscheck` | Same, and compares the latest week with Tradingster |
| `node fetcher/run.js --force` | Rebuilds the files even if the date is not newer |

Files: `config.js` (codes, history length), `sources/cftc.js` (main source), `sources/tradingster.js` (cross-check only),
`sources/cftc-schedule.js` (official release dates → `data/schedule.json`, so holiday delays are not shown as "late"),
`validate.js` (checks every row), `build.js` (weekly series, engine input, 26/52-week ranges), `run.js` (the steps).

Publishing rules: all 8 currencies must share the same new date; every row must be whole numbers and pass
NC long + spreads + Comm long = total long (same for short); otherwise nothing is published, the old data stays,
`status.json` records the error and the run is marked failed.
