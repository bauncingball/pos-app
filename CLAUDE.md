# POS app

A mobile-first point-of-sale web app (React 19 + Vite) with a Google Sheets backend.
The owner is building it for a store in the Philippines; currency defaults to ₱.

- Live site: https://bauncingball.github.io/pos-app/ (GitHub Pages, `gh-pages` branch)
- Repo: https://github.com/bauncingball/pos-app (public, `main` branch)

## Commands

- `npm run dev -- --host`: dev server at http://localhost:5173/, with a Network URL for testing on a phone over Wi-Fi
- `npm run build`: production build into `dist/` (served from base `/pos-app/`; dev serves from `/`)
- `npm run lint`: oxlint (the remaining set-state-in-effect and purity warnings are expected data-fetching patterns)
- `npm run deploy`: build and push `dist/` to the `gh-pages` branch, so the live site updates in 1–2 minutes
- Save code to GitHub with a normal `git add` / `git commit` / `git push` on `main`. Deploying and pushing are separate steps; usually do both.

## Architecture

- `src/api.js`: the only data layer. Every action (`getItems`, `saveItem`, `deleteItem`, `adjustStock`, `getStockLog`, `createSale`, `getSales`, `refundSale`) runs either:
  - **remote**: POST to the Apps Script web app with `Content-Type: text/plain` (avoids a CORS preflight, which Apps Script can't answer), body `{action, key, payload}`; or
  - **demo**: a localStorage store with the same behavior, used whenever no backend URL is set in Settings.
  Keep the two in sync when you change behavior.
- Sales go through an **outbox**: on a network error, the sale is queued in localStorage and retried by `syncOutbox()` (every 30 s and on `online`). The server ignores duplicate `sale_id`s, so retries are safe.
- `apps-script/Code.gs`: the backend, which the user pastes into script.google.com. `setup()` creates two spreadsheets, stores their IDs and an API key in Script Properties, and logs the key:
  - **POS Inventory**: tabs `Items`, `StockLog`
  - **POS Sales**: tabs `Sales`, `SaleItems`
  Columns are read by header name, so users can reorder columns. Writes use `LockService`. Stock changes only via sales, refunds or `adjustStock`, and each one is logged to `StockLog`. Deleting an item sets `active = false`.
  After changing Code.gs, the user must paste it again and redeploy (Deploy → Manage deployments → new version).
- Screens: `SaleScreen.jsx` (grid, ticket, payment, done), `ReceiptsScreen.jsx`, `InventoryScreen.jsx` (item editor with Details/Stock/History), `SettingsScreen.jsx`. Shell and tab bar: `App.jsx`.
- `src/ui.jsx`: shared components only (Page, Sheet, Group, Cell, InputCell, Switch, Segmented, SearchField, Stepper, Empty, DialogHost, Toast). Non-component helpers and hooks go in `src/lib.js` (money/moneyShort, dates, stockState, useMedia, `confirmDialog()`). `src/Icon.jsx` has hand-drawn line icons.

## Design rules

The UI follows Apple's Human Interface Guidelines (iOS look):
- large titles with a translucent nav bar that appears on scroll
- inset grouped lists, modal sheets with Cancel/Save text buttons, iOS-style alerts through `confirmDialog()` (never `window.confirm`)
- system colors as CSS variables in `src/index.css`, with automatic dark mode
- Title Case for buttons and headers

Use only the CSS variables, never hard-coded colors, so dark mode keeps working. Don't use Apple's own icons, logos or trademarked assets: draw new icons in `Icon.jsx`. Check changes at phone width (390px), tablet width (≥820px, where the ticket sits in a side pane) and in dark mode.

## Testing

There is no test suite in the repo. For logic changes, exercise `api.js` in demo mode with Node by shimming `localStorage`. For UI changes, screenshot the app with puppeteer-core driving the installed Edge (`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`). Do this in a temporary folder, not the repo. The Apps Script backend can't be run locally.

## Environment quirks (Windows)

- Node, npm and gh were installed after older shells started. If `node` or `gh` is "not found", refresh PATH:
  `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
  gh lives at `C:\Program Files\GitHub CLI\gh.exe`.
- Don't rewrite source files with Windows PowerShell `Get-Content`/`Set-Content`: it misreads UTF-8 and corrupts characters like ₱ · ’ →. Use the Edit/Write tools.
- Git 2.40 is older than gh recommends; it works, but `winget upgrade Git.Git` would silence the token warning. Git uses gh as its credential helper for github.com.
