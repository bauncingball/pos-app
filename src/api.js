// Data layer. Talks to the Google Apps Script backend when configured,
// otherwise runs a local demo store in localStorage with the same actions.

const LS = {
  settings: 'pos.settings',
  items: 'pos.cache.items',
  outbox: 'pos.outbox',
  demo: 'pos.demo',
};

const read = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const round2 = (n) => Math.round(n * 100) / 100;

// ---------- Settings ----------

const DEFAULT_SETTINGS = { url: '', key: '', currency: '₱', storeName: 'My Store' };
export const getSettings = () => ({ ...DEFAULT_SETTINGS, ...read(LS.settings, {}) });
export const saveSettings = (s) => write(LS.settings, s);
export const isDemo = () => !getSettings().url;

// ---------- Remote ----------

class NetworkError extends Error {}

async function remote(action, payload) {
  const { url, key } = getSettings();
  let res;
  try {
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, key, payload }),
    });
  } catch {
    throw new NetworkError('Cannot reach Google Sheets. Check your connection.');
  }
  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error('The backend URL did not return valid data. Check the URL in Settings and that the web app access is "Anyone".');
  }
  if (!body.ok) throw new Error(body.error || 'Request failed');
  return body.data;
}

// ---------- Demo store ----------

const SAMPLE = [
  ['Iced Coffee', 'Drinks', 95, 35, 40, '#c47a3d'],
  ['Hot Latte', 'Drinks', 110, 40, 30, '#8a5a3b'],
  ['Milk Tea', 'Drinks', 100, 38, 25, '#d9a066'],
  ['Bottled Water', 'Drinks', 25, 10, 60, '#4a90c2'],
  ['Ham Sandwich', 'Food', 120, 55, 12, '#e0b84a'],
  ['Chicken Rice Bowl', 'Food', 160, 75, 8, '#d9763d'],
  ['Chocolate Chip Cookie', 'Snacks', 45, 15, 3, '#7a5230'],
  ['Banana Bread', 'Snacks', 65, 25, 10, '#c9a227'],
];

function demoDb() {
  let db = read(LS.demo, null);
  if (!db) {
    db = {
      seq: 0,
      items: SAMPLE.map(([name, category, price, cost, stock, color], i) => ({
        id: uid(), sku: `SKU${String(i + 1).padStart(3, '0')}`, name, category, price, cost, stock,
        low_stock: 5, track_stock: true, color, active: true,
      })),
      sales: [],
      log: [],
    };
    write(LS.demo, db);
  }
  return db;
}

function demoStock(db, item, change, reason, ref, note = '') {
  item.stock = round2(Number(item.stock) + change);
  db.log.push({ timestamp: new Date().toISOString(), item_id: item.id, sku: item.sku, name: item.name, change, stock_after: item.stock, reason, ref, note });
}

const DEMO = {
  ping: () => ({ time: new Date().toISOString() }),
  getItems: (_, db) => db.items.filter((i) => i.active),
  saveItem: ({ item }, db) => {
    if (!item.name?.trim()) throw new Error('Item name is required.');
    if (item.sku && db.items.some((i) => i.active && i.sku === item.sku && i.id !== item.id))
      throw new Error(`SKU "${item.sku}" is already used.`);
    const existing = db.items.find((i) => i.id === item.id);
    if (existing) {
      Object.assign(existing, { ...item, stock: existing.stock });
      return existing;
    }
    const rec = { ...item, id: uid(), stock: 0, active: true };
    db.items.push(rec);
    if (Number(item.stock)) demoStock(db, rec, Number(item.stock), 'initial stock', '');
    return rec;
  },
  deleteItem: ({ id }, db) => {
    const it = db.items.find((i) => i.id === id);
    if (it) it.active = false;
    return { id };
  },
  adjustStock: ({ id, change, reason, note }, db) => {
    const it = db.items.find((i) => i.id === id);
    if (!it) throw new Error('Item not found.');
    demoStock(db, it, Number(change), reason || 'adjustment', '', note);
    return { id, stock: it.stock };
  },
  getStockLog: ({ id, limit = 100 }, db) =>
    db.log.filter((l) => !id || l.item_id === id).slice(-limit).reverse(),
  createSale: ({ sale }, db) => {
    const dupe = db.sales.find((s) => s.sale_id === sale.sale_id);
    if (dupe) return { ...dupe, duplicate: true };
    db.seq += 1;
    const receipt_no = 'R' + String(db.seq).padStart(6, '0');
    let subtotal = 0, count = 0;
    const lines = sale.lines.map((l) => {
      const line_total = round2(l.qty * l.price);
      subtotal += line_total;
      count += l.qty;
      const it = db.items.find((i) => i.id === l.item_id);
      if (it?.track_stock) demoStock(db, it, -l.qty, 'sale', receipt_no);
      return { ...l, line_total };
    });
    subtotal = round2(subtotal);
    const discount = Math.min(round2(sale.discount || 0), subtotal);
    const total = round2(subtotal - discount);
    const tendered = sale.tendered || total;
    const rec = {
      receipt_no, sale_id: sale.sale_id, timestamp: sale.timestamp, subtotal, discount, total,
      payment_method: sale.payment_method, tendered, change: round2(Math.max(0, tendered - total)),
      items_count: count, status: 'completed', note: sale.note || '', lines,
    };
    db.sales.push(rec);
    return { ...rec, stock: Object.fromEntries(db.items.map((i) => [i.id, i.stock])) };
  },
  getSales: ({ limit = 100 }, db) => db.sales.slice(-limit).reverse(),
  refundSale: ({ sale_id }, db) => {
    const s = db.sales.find((x) => x.sale_id === sale_id);
    if (!s) throw new Error('Sale not found.');
    if (s.status === 'refunded') throw new Error('This sale was already refunded.');
    s.lines.forEach((l) => {
      const it = db.items.find((i) => i.id === l.item_id);
      if (it?.track_stock) demoStock(db, it, l.qty, 'refund', s.receipt_no);
    });
    s.status = 'refunded';
    return { sale_id, status: 'refunded' };
  },
};

async function demo(action, payload) {
  await new Promise((r) => setTimeout(r, 120));
  const db = demoDb();
  const out = DEMO[action](payload || {}, db);
  write(LS.demo, db);
  return structuredClone(out);
}

export function resetDemo() {
  localStorage.removeItem(LS.demo);
}

// ---------- Public API ----------

const call = (action, payload) => (isDemo() ? demo(action, payload) : remote(action, payload));

export const ping = () => call('ping');

export async function getItems() {
  try {
    const items = await call('getItems');
    write(LS.items, items);
    return { items, offline: false };
  } catch (e) {
    if (e instanceof NetworkError) return { items: read(LS.items, []), offline: true };
    throw e;
  }
}
export const cachedItems = () => read(LS.items, []);

export const saveItem = (item) => call('saveItem', { item });
export const deleteItem = (id) => call('deleteItem', { id });
export const adjustStock = (id, change, reason, note) => call('adjustStock', { id, change, reason, note });
export const getStockLog = (id) => call('getStockLog', { id, limit: 50 });
export const getSales = () => call('getSales', { limit: 200 });
export const refundSale = (sale_id) => call('refundSale', { sale_id });

// Sales go through an outbox so a dropped connection never loses a sale.
export const pendingSales = () => read(LS.outbox, []);

export async function createSale(sale) {
  try {
    return { ...(await call('createSale', { sale })), queued: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    write(LS.outbox, [...pendingSales(), sale]);
    return { ...sale, receipt_no: 'PENDING', status: 'pending', queued: true };
  }
}

let syncing = false;
export async function syncOutbox() {
  if (syncing || isDemo()) return 0;
  syncing = true;
  let sent = 0;
  try {
    for (const sale of pendingSales()) {
      await call('createSale', { sale }); // server ignores duplicates by sale_id
      write(LS.outbox, pendingSales().filter((s) => s.sale_id !== sale.sale_id));
      sent++;
    }
  } catch {
    // still offline; try again later
  } finally {
    syncing = false;
  }
  return sent;
}
