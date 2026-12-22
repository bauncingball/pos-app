# POS

A mobile-first point-of-sale web app with a Google Sheets backend.

- **Sale:** item grid with search and categories, ticket with quantities and discounts, Cash / Card / GCash / Other payments, receipts.
- **Receipts:** daily totals, sales history, refunds (items go back into stock).
- **Inventory:** add, edit and delete items, low- and out-of-stock alerts, receive, recount and write-off stock, and a full stock history.
- **Offline-safe:** sales made without a connection are saved on the device and synced automatically.

Data lives in two Google Sheets created by the backend script: **POS Inventory** (`Items`, `StockLog`) and **POS Sales** (`Sales`, `SaleItems`). Until a backend is connected, the app runs in demo mode on local sample data.

## Run locally

```
npm install
npm run dev -- --host
```

Open the Network URL on a phone on the same Wi-Fi.

## Live app

https://bauncingball.github.io/pos-app/

To publish changes, run `npm run deploy`. It builds the app and pushes it to the `gh-pages` branch, and the site updates within a minute or two.

## Connect Google Sheets

1. Go to [script.google.com](https://script.google.com) and create a new project.
2. Paste in the contents of [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. Pick `setup` in the function menu, click **Run**, and approve access. The log shows the two sheet links and your API key.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**. Copy the URL.
5. In the app, open **Settings**, paste the URL and API key, and tap **Save**.

The API key is entered in the app at runtime and is never stored in this repository.
