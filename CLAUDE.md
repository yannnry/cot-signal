> **Note (28 Nov 2026):** this file describes the OLD multi-tab app and is out of date. It will be rewritten in step 6.
> The current app is a single page fed by `fetcher/`. For the publishing task, follow `SETUP-FOR-CLAUDE-CODE.md`.

# COT Analyzer — Project Memory
> Single source of truth for AI-assisted maintenance.
> Update this file whenever the codebase changes.

---

## 1. What the App Does

A professional **Commitment of Traders (COT) Report Analyzer** for forex traders.
Users enter 3 weeks of CFTC COT data for two currencies, and the app:
- Calculates z-scores across 5 signals (NC position, NC momentum, NC longs, NC shorts, Commercials)
- Computes a COT Index (0–100) using a 26-week and 52-week historical NC Net range
- Runs a conviction engine that reconciles z-score momentum with COT Index structural context
- Produces a tiered verdict: HIGH_CONVICTION / MODERATE / LOW_CONVICTION / EXTREME_RISK
- Generates a cross-pair bias (Bullish / Bearish / Neutral / Contested)
- Detects rapid NC Net velocity shifts (≥50% WoW = warn, ≥75% = extreme)
- Saves a printable report to a new tab via localStorage

**For educational use only. Not financial advice.**

---

## 2. Main Pages

| Page | Purpose |
|---|---|
| `index.html` | Main app — 3-tab SPA (COT Signal Engine, Macroeconomics, Retail Sentiment) |
| `report.html` | Standalone printable report, opened in a new tab, reads from localStorage |

### Tabs on index.html
- **COT Signal Engine** — Excel import, pair dashboard, manual form entry, full analysis output
- **Macroeconomics** — Coming soon placeholder
- **Retail Sentiment** — Embeds a live Myfxbook widget

---

## 3. Folder / File Structure

```
cot-analyzer/
├── index.html              ← Main SPA shell
├── report.html             ← Standalone printable report (self-contained)
├── CLAUDE.md               ← This file
│
├── css/
│   ├── tokens.css          ← ALL CSS custom properties (:root vars only)
│   ├── base.css            ← Reset, body, keyframe animations, scrollbar
│   ├── layout.css          ← Navbar, page-wrap, tabs, container, analysis-grid, footer
│   ├── components.css      ← Buttons, badges, chips, section-panel, summary-box, divider, tooltip
│   ├── forms.css           ← COT controls strip, date cards, num inputs, historical range card
│   ├── analysis.css        ← Verdict banners, score bars, signals, net table, formula blocks,
│   │                          COT index section, pair verdict, conviction/velocity banners,
│   │                          pair conflict banner, COT zone pills, override notices
│   ├── import.css          ← Import panel, dropzone, currency chips, pair selectors, toast
│   ├── dashboard.css       ← Pair dashboard table, detail drawer, in-drawer floating nav (pd-float-nav)
│   ├── modals.css          ← Legend modal, main-page floating side nav (float-nav)
│   └── pages.css           ← Coming soon page, Retail Sentiment page, Myfxbook widget
│
└── js/
    ├── utils.js            ← Pure helpers: formatNumber, formatSigned, formatDate,
    │                          formatDateForInput, clamp, mean, std, zScore,
    │                          scoreToPct, biasFromScore, getStrength, getClass
    ├── analysis.js         ← COT engine: analyzeCurrency(), compareCurrencies(),
    │                          COT_CFG constants, all private analysis helpers (_buildSignal,
    │                          _detectNcVelocity, _calcCotIndex, _getCotZone,
    │                          _buildCotIndexResult, _buildConvictionAssessment)
    ├── render.js           ← HTML generation: renderCurrencyFormHTML(), buildCurrencyResult(),
    │                          buildPairResult(), buildCotIndexSection(), and all private
    │                          render helpers (_renderNetTableRows, _renderFormulaRows,
    │                          _renderSignalCards, _buildTradeBiasHTML,
    │                          _buildCotIndexAgreementBlock, _buildCotScaleMarkers)
    ├── ui.js               ← DOM wiring: DOMContentLoaded entry point, navbar scroll,
    │                          tabs, buildCurrencyForms() (public — used by import.js),
    │                          floating side nav, legend modal, analysis run, report export,
    │                          form data reading, snapshot save/restore, retail sentiment widget
    ├── import.js           ← IIFE: Excel (.xlsx) file parsing via SheetJS, dropzone UI,
    │                          currency select population, form fill, dispatches
    │                          'cotDataImported' CustomEvent with parsed data
    └── dashboard.js        ← IIFE: listens for 'cotDataImported', runs all 28 pairs,
                               renders pair dashboard table, detail drawer (slide-in panel),
                               in-drawer float nav portaled to <body>, Driver.js onboarding tour
```

---

## 4. Role of Each File — Detail

### HTML
| File | Notes |
|---|---|
| `index.html` | Loads all CSS then JS in dependency order. Contains all static HTML shells. No inline JS except the Myfxbook widget script tag. |
| `report.html` | Fully self-contained. Has its own `<style>` block (mirrors tokens from tokens.css) and its own `<script>` block (mirrors utils from utils.js). Does NOT import any external JS or CSS files. Reads `cot_report_${id}` from localStorage. |

### CSS load order in index.html (must not be changed)
```
tokens.css → base.css → layout.css → components.css → forms.css →
analysis.css → import.css → dashboard.css → modals.css → pages.css
```
`tokens.css` must always be first — every other file depends on its CSS variables.

### JS load order in index.html (must not be changed)
```
utils.js → analysis.js → render.js → ui.js → import.js → dashboard.js
```
Each file depends on globals exposed by files loaded before it.

### Global function contracts (functions intentionally global)
| Function | Defined in | Used by |
|---|---|---|
| `formatNumber`, `formatSigned`, `formatDate`, `formatDateForInput`, `getClass`, `clamp`, `zScore`, `scoreToPct`, `biasFromScore`, `getStrength`, `mean`, `std` | `utils.js` | `analysis.js`, `render.js`, `ui.js` |
| `analyzeCurrency`, `compareCurrencies`, `COT_CFG` | `analysis.js` | `ui.js`, `dashboard.js` |
| `renderCurrencyFormHTML`, `buildCurrencyResult`, `buildPairResult`, `buildCotIndexSection` | `render.js` | `ui.js`, `dashboard.js` |
| `buildCurrencyForms` | `ui.js` | `import.js` (called after applying data to form) |
| `openReport` | `ui.js` | Called by float nav save button |
| `window.cotDashboard` | `dashboard.js` | Public API: `{ openDetail, closeDetail, startTour }` |

### Private function convention
All private functions within `analysis.js`, `render.js`, `import.js`, `dashboard.js` are prefixed with `_` (e.g. `_buildSignal`, `_renderNetTableRows`, `_processFile`).

---

## 5. Which Files to Edit for Each Task Type

| Task | Files to edit |
|---|---|
| Change a color, spacing, or font | `css/tokens.css` only |
| Change navbar, tab layout, container width | `css/layout.css` |
| Change a button, badge, chip, panel style | `css/components.css` |
| Change form input appearance | `css/forms.css` |
| Change verdict banner, signal card, COT index, formula block | `css/analysis.css` |
| Change import panel UI | `css/import.css` |
| Change dashboard table, detail drawer, drawer float nav | `css/dashboard.css` |
| Change legend modal, main-page float nav | `css/modals.css` |
| Change Coming Soon or Retail Sentiment pages | `css/pages.css` |
| Change app HTML structure / add new section | `index.html` |
| Change report page layout | `report.html` |
| Change math / scoring / analysis logic | `js/analysis.js` |
| Change formatting helpers / utility math | `js/utils.js` |
| Change HTML output of any analysis result | `js/render.js` |
| Change form wiring, button events, tab behavior | `js/ui.js` |
| Change Excel parsing / import flow | `js/import.js` |
| Change dashboard table / detail drawer / tour | `js/dashboard.js` |
| Change printed report content | `report.html` (its inline `<script>`) |

---

## 6. Coding Conventions

### General
- Vanilla HTML, CSS, JavaScript. No build tools. No frameworks. No TypeScript.
- `'use strict'` at the top of every JS file.
- `import.js` and `dashboard.js` are IIFEs — they do not pollute global scope except for their explicitly declared public APIs.
- Private functions prefixed with `_`.
- All logic files (utils, analysis) have zero DOM access.

### CSS
- CSS custom properties live **only** in `tokens.css`. Never hard-code a color or radius anywhere else.
- Use `var(--token-name)` everywhere.
- Each CSS file has one clear responsibility — do not add analysis styles to layout.css etc.
- Mobile-first within each file: base styles first, then `@media (max-width: ...)` blocks at the bottom.
- Breakpoints used: `1180px`, `1024px`, `820px`, `640px`, `420px`.

### JavaScript
- `utils.js` functions must remain pure (no DOM, no side effects).
- `analysis.js` functions must remain pure (no DOM, no HTML strings).
- `render.js` functions take data objects and return HTML strings only — no `document.getElementById` inside render functions.
- `ui.js` owns all `document.getElementById`, `addEventListener`, and `innerHTML =` assignments for the main page.
- `dashboard.js` owns its own DOM within `#pairDashboard`, `#pairDetailOverlay`, and the portaled `#pdFloatNav`.

### Naming
- CSS classes: `kebab-case`
- CSS modifier classes: `bull`, `bear`, `neutral`, `pos`, `neg`, `active`, `open`, `hidden`
- JS functions: `camelCase`
- JS private: `_camelCase`
- JS constants: `UPPER_SNAKE_CASE` (e.g. `COT_CFG`, `VALID_PAIRS`)

---

## 7. Important Constraints

### Must not break
- Script load order in `index.html` — changing it will break global dependencies.
- `buildCurrencyForms()` must remain a global function — `import.js` calls it directly.
- `analyzeCurrency()` and `compareCurrencies()` must remain global — `dashboard.js` calls them directly.
- `buildCurrencyResult()`, `buildPairResult()`, `buildCotIndexSection()` must remain global — `dashboard.js` calls them.

### report.html is intentionally self-contained
- It does NOT link to `css/` or `js/` files.
- Its inline `<style>` block mirrors `tokens.css` design tokens.
- Its inline `<script>` block mirrors the utility functions from `utils.js`.
- If you update a token or utility, update `report.html` too if it affects the report view.

### Float nav portaling (dashboard.js)
- `#pdFloatNav` is created by JS and appended to `<body>` — NOT inside the drawer.
- This is intentional: `#pairDetailContent` uses CSS `transform` (slide animation) and `#pairDetailOverlay` uses `backdrop-filter`, both of which create new containing blocks that break `position: fixed`. Portaling to `<body>` escapes this.
- Do not move this element back inside the drawer.

### localStorage keys
- Main app report saves: `cot_report_${timestamp}`
- Tour done flag: `cot_dash_tour_done`
- Reports older than 24 hours are pruned on each save.

### External dependencies (CDN — do not remove)
- **SheetJS** (`xlsx.full.min.js`) — required by `import.js` for Excel parsing
- **Driver.js** (`driver.js.iife.js` + `driver.css`) — required by `dashboard.js` for onboarding tour
- **Google Fonts** — Playfair Display, Outfit, JetBrains Mono
- **Myfxbook widget script** — embedded in Retail Sentiment tab

### COT_CFG (in analysis.js) — engine tuning constants
```js
neutralZ:         0.35   // z-score below this = neutral signal
mildZ:            0.85   // z-score above this = moderate (score: 1)
strongZ:          1.35   // z-score above this = strong (score: 2)
neutralScoreBand: 1      // total score within ±1 = neutral bias
fixedMaxScore:    10     // denominator for % display
cotExtremeLow:    20     // COT Index ≤ 20 = Extreme Short (bull signal)
cotExtremeHigh:   80     // COT Index ≥ 80 = Extreme Long (bear signal)
velocityWarnPct:  50     // NC Net WoW % change ≥ 50 = velocity warning
```
Changing these values changes all analysis output. Treat with care.

### Excel import — expected sheet structure
- One sheet per currency: `AUD`, `GBP`, `CAD`, `EUR`, `JPY`, `CHF`, `USD`, `NZD`, `GOLD`, `SILVER`
- Rows 62–64 = three most recent COT weeks
- Column C = NC Long, D = NC Short, N = COM Long, O = COM Short
- Optional sheet named `COT Index` with currency codes in col B, hi/lo ranges in cols C, D, F, G

---

## 8. Known Patterns & AI Notes

### Adding a new analysis signal
1. Add the signal to the `signals` array in `analyzeCurrency()` in `analysis.js` using `_buildSignal()`
2. Add its label to the `_SIGNAL_NOTES` object in `analysis.js`
3. No CSS changes needed — signal cards render dynamically from the signals array in `render.js`

### Adding a new currency to the Excel importer
Add the currency code string to the `CURRENCY_SHEETS` array at the top of `import.js`.

### Adding a new valid forex pair to the dashboard
Add a `['BASE', 'QUOTE']` entry to the `VALID_PAIRS` array at the top of `dashboard.js`.

### Changing the conviction tier logic
All conviction tier decisions live in `_buildConvictionAssessment()` in `analysis.js`.
The hierarchy is: COT Index extremes override z-score momentum.
The tier CSS classes (`tier-high`, `tier-moderate`, `tier-low`, `tier-extreme`) are in `css/analysis.css`.

### Changing score bar animations
Score bars use `data-pct` attributes. They start at `width: 0%` and are animated to `data-pct%` via `setTimeout` after innerHTML is set. This is wired in `ui.js` (`_renderResults`) and `dashboard.js` (`_openDetail`). Do not remove `data-pct` attributes from render output.

### The `biasFromScore()` function signature
```js
biasFromScore(score, neutralBand)
// neutralBand is optional — defaults to 1 if omitted
// Used in analysis.js as: biasFromScore(totalScore, COT_CFG.neutralScoreBand)
```

### report.html render functions
`report.html` has its own local versions of `renderCurrencyBlock` and `renderPairBlock` that are simpler than the main app's versions (no conviction banners, no velocity warnings, uses a plain trade bias text string instead). This is intentional — the report is a clean summary, not the full interactive output. Keep them separate.

---

## 9. What Does NOT Exist (do not invent)

- No backend, no API calls, no server
- No user accounts or authentication
- No database — localStorage only
- No build system, no npm, no bundler
- No CSS preprocessor (no SCSS/LESS)
- No React, Vue, or any JS framework
- The Macroeconomics tab has no functionality — it is a Coming Soon placeholder
- There is no dark/light mode toggle — the app is dark-mode only