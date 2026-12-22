/**
 * POS backend for Google Sheets.
 *
 * Setup (one time):
 *   1. Go to https://script.google.com and create a New project.
 *   2. Replace the contents of Code.gs with this file and save.
 *   3. Choose the `setup` function in the toolbar and click Run. Approve the permissions.
 *      This creates two spreadsheets in your Drive ("POS Inventory" and "POS Sales")
 *      and prints the API key in the execution log.
 *   4. Deploy > New deployment > type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Copy the Web app URL.
 *   5. In the POS app open Settings and paste the URL and the API key.
 */

var SCHEMA = {
  inventory: {
    Items: ['id', 'sku', 'name', 'category', 'price', 'cost', 'stock', 'low_stock', 'track_stock', 'color', 'active', 'updated_at'],
    StockLog: ['timestamp', 'item_id', 'sku', 'name', 'change', 'stock_after', 'reason', 'ref', 'note'],
  },
  sales: {
    Sales: ['receipt_no', 'sale_id', 'timestamp', 'subtotal', 'discount', 'total', 'payment_method', 'tendered', 'change', 'items_count', 'status', 'note'],
    SaleItems: ['receipt_no', 'sale_id', 'timestamp', 'item_id', 'sku', 'name', 'qty', 'price', 'cost', 'line_total'],
  },
};

// ---------- Setup ----------

function setup() {
  var props = PropertiesService.getScriptProperties();
  var invId = props.getProperty('INVENTORY_ID');
  var salesId = props.getProperty('SALES_ID');

  if (!invId) {
    invId = SpreadsheetApp.create('POS Inventory').getId();
    props.setProperty('INVENTORY_ID', invId);
  }
  if (!salesId) {
    salesId = SpreadsheetApp.create('POS Sales').getId();
    props.setProperty('SALES_ID', salesId);
  }
  ensureSheets_(SpreadsheetApp.openById(invId), SCHEMA.inventory);
  ensureSheets_(SpreadsheetApp.openById(salesId), SCHEMA.sales);

  var key = props.getProperty('API_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('API_KEY', key);
  }
  if (!props.getProperty('RECEIPT_SEQ')) props.setProperty('RECEIPT_SEQ', '0');

  Logger.log('Inventory sheet: https://docs.google.com/spreadsheets/d/' + invId);
  Logger.log('Sales sheet:     https://docs.google.com/spreadsheets/d/' + salesId);
  Logger.log('API KEY (paste into the app Settings): ' + key);
}

function ensureSheets_(ss, tabs) {
  Object.keys(tabs).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = tabs[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      // Add any missing columns at the end, never reorder the user's sheet.
      var existing = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      headers.forEach(function (h) {
        if (existing.indexOf(h) === -1) {
          sh.getRange(1, sh.getLastColumn() + 1).setValue(h).setFontWeight('bold');
        }
      });
    }
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
}

// ---------- HTTP ----------

function doGet() {
  return ContentService.createTextOutput('POS API is running. Use POST requests from the app.');
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    if (!props.getProperty('API_KEY')) throw new Error('Backend not set up. Run setup() in the Apps Script editor.');
    if (req.key !== props.getProperty('API_KEY')) throw new Error('Invalid API key.');
    var fn = ACTIONS[req.action];
    if (!fn) throw new Error('Unknown action: ' + req.action);
    out = { ok: true, data: fn(req.payload || {}) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

var ACTIONS = {
  ping: function () {
    return { time: new Date().toISOString() };
  },
  getItems: function () {
    return readTable_(inv_('Items')).rows.filter(function (r) { return r.id && truthy_(r.active, true); }).map(cleanItem_);
  },
  saveItem: function (p) {
    return withLock_(function () { return saveItem_(p.item); });
  },
  deleteItem: function (p) {
    return withLock_(function () {
      var t = readTable_(inv_('Items'));
      var row = findRow_(t, 'id', p.id);
      if (!row) throw new Error('Item not found.');
      t.sheet.getRange(row.rowNum, t.col.active + 1).setValue(false);
      t.sheet.getRange(row.rowNum, t.col.updated_at + 1).setValue(new Date());
      return { id: p.id };
    });
  },
  adjustStock: function (p) {
    return withLock_(function () {
      var change = Number(p.change);
      if (!isFinite(change) || change === 0) throw new Error('Change must be a non-zero number.');
      var t = readTable_(inv_('Items'));
      var row = findRow_(t, 'id', p.id);
      if (!row) throw new Error('Item not found.');
      var after = changeStock_(t, row, change, p.reason || 'adjustment', '', p.note || '');
      return { id: p.id, stock: after };
    });
  },
  getStockLog: function (p) {
    var rows = readTable_(inv_('StockLog')).rows;
    if (p.id) rows = rows.filter(function (r) { return String(r.item_id) === String(p.id); });
    return rows.slice(-(p.limit || 100)).reverse().map(function (r) {
      r.timestamp = iso_(r.timestamp);
      return r;
    });
  },
  createSale: function (p) {
    return withLock_(function () { return createSale_(p.sale); });
  },
  getSales: function (p) {
    var limit = p.limit || 100;
    var sales = readTable_(sales_('Sales')).rows.filter(function (r) { return r.sale_id; });
    sales = sales.slice(-limit).reverse();
    var wanted = {};
    sales.forEach(function (s) { wanted[s.sale_id] = []; });
    readTable_(sales_('SaleItems')).rows.forEach(function (li) {
      if (wanted[li.sale_id]) wanted[li.sale_id].push(li);
    });
    return sales.map(function (s) {
      s.timestamp = iso_(s.timestamp);
      s.lines = wanted[s.sale_id].map(function (li) {
        return { item_id: li.item_id, sku: li.sku, name: li.name, qty: num_(li.qty), price: num_(li.price), line_total: num_(li.line_total) };
      });
      ['subtotal', 'discount', 'total', 'tendered', 'change', 'items_count'].forEach(function (k) { s[k] = num_(s[k]); });
      return s;
    });
  },
  refundSale: function (p) {
    return withLock_(function () {
      var t = readTable_(sales_('Sales'));
      var row = findRow_(t, 'sale_id', p.sale_id);
      if (!row) throw new Error('Sale not found.');
      if (row.data.status === 'refunded') throw new Error('This sale was already refunded.');
      var items = readTable_(inv_('Items'));
      readTable_(sales_('SaleItems')).rows.forEach(function (li) {
        if (li.sale_id !== p.sale_id) return;
        var it = findRow_(items, 'id', li.item_id);
        if (it && truthy_(it.data.track_stock, true)) changeStock_(items, it, num_(li.qty), 'refund', row.data.receipt_no, '');
      });
      t.sheet.getRange(row.rowNum, t.col.status + 1).setValue('refunded');
      return { sale_id: p.sale_id, status: 'refunded' };
    });
  },
};

// ---------- Logic ----------

function saveItem_(item) {
  if (!item || !String(item.name || '').trim()) throw new Error('Item name is required.');
  var t = readTable_(inv_('Items'));
  var now = new Date();
  var existing = item.id ? findRow_(t, 'id', item.id) : null;

  if (item.sku) {
    var dup = t.rows.filter(function (r) {
      return r.sku && String(r.sku) === String(item.sku) && r.id !== item.id && truthy_(r.active, true);
    });
    if (dup.length) throw new Error('SKU "' + item.sku + '" is already used by ' + dup[0].name + '.');
  }

  var rec = {
    id: item.id || Utilities.getUuid(),
    sku: item.sku || '',
    name: String(item.name).trim(),
    category: item.category || '',
    price: num_(item.price),
    cost: num_(item.cost),
    low_stock: num_(item.low_stock),
    track_stock: item.track_stock !== false,
    color: item.color || '',
    active: true,
    updated_at: now,
  };

  if (existing) {
    rec.stock = num_(existing.data.stock); // stock changes only through adjustStock / sales
    writeRow_(t, existing.rowNum, rec);
  } else {
    rec.stock = 0;
    t.sheet.appendRow(t.headers.map(function (h) { return h in rec ? rec[h] : ''; }));
    var initial = num_(item.stock);
    if (initial) {
      var fresh = readTable_(inv_('Items'));
      changeStock_(fresh, findRow_(fresh, 'id', rec.id), initial, 'initial stock', '', '');
      rec.stock = initial;
    }
  }
  return cleanItem_(rec);
}

function createSale_(sale) {
  if (!sale || !sale.sale_id) throw new Error('Missing sale_id.');
  if (!sale.lines || !sale.lines.length) throw new Error('The ticket is empty.');

  var salesT = readTable_(sales_('Sales'));
  var dupe = findRow_(salesT, 'sale_id', sale.sale_id);
  if (dupe) return { receipt_no: dupe.data.receipt_no, sale_id: sale.sale_id, duplicate: true };

  var props = PropertiesService.getScriptProperties();
  var seq = Number(props.getProperty('RECEIPT_SEQ') || 0) + 1;
  props.setProperty('RECEIPT_SEQ', String(seq));
  var receiptNo = 'R' + ('00000' + seq).slice(-6);
  var ts = sale.timestamp ? new Date(sale.timestamp) : new Date();

  var items = readTable_(inv_('Items'));
  var subtotal = 0, count = 0, lineRows = [];
  sale.lines.forEach(function (l) {
    var qty = num_(l.qty), price = num_(l.price);
    var it = findRow_(items, 'id', l.item_id);
    var lineTotal = round2_(qty * price);
    subtotal += lineTotal;
    count += qty;
    lineRows.push([receiptNo, sale.sale_id, ts, l.item_id, it ? it.data.sku : (l.sku || ''), l.name, qty, price, it ? num_(it.data.cost) : 0, lineTotal]);
    if (it && truthy_(it.data.track_stock, true)) changeStock_(items, it, -qty, 'sale', receiptNo, '');
  });
  subtotal = round2_(subtotal);
  var discount = Math.min(round2_(num_(sale.discount)), subtotal);
  var total = round2_(subtotal - discount);
  var tendered = num_(sale.tendered) || total;

  var li = sales_('SaleItems');
  li.getRange(li.getLastRow() + 1, 1, lineRows.length, lineRows[0].length).setValues(alignRows_(li, SCHEMA.sales.SaleItems, lineRows));

  var rec = {
    receipt_no: receiptNo, sale_id: sale.sale_id, timestamp: ts, subtotal: subtotal, discount: discount,
    total: total, payment_method: sale.payment_method || 'Cash', tendered: tendered,
    change: round2_(Math.max(0, tendered - total)), items_count: count, status: 'completed', note: sale.note || '',
  };
  salesT.sheet.appendRow(salesT.headers.map(function (h) { return h in rec ? rec[h] : ''; }));

  rec.timestamp = ts.toISOString();
  rec.stock = {};
  items.rows.forEach(function (r) { rec.stock[r.id] = num_(r.stock); });
  return rec;
}

function changeStock_(t, row, change, reason, ref, note) {
  var after = round2_(num_(row.data.stock) + change);
  t.sheet.getRange(row.rowNum, t.col.stock + 1).setValue(after);
  t.sheet.getRange(row.rowNum, t.col.updated_at + 1).setValue(new Date());
  row.data.stock = after;
  t.rows[row.rowNum - 2].stock = after;
  inv_('StockLog').appendRow([new Date(), row.data.id, row.data.sku, row.data.name, change, after, reason, ref, note]);
  return after;
}

// ---------- Sheet helpers ----------

function inv_(name) { return SpreadsheetApp.openById(prop_('INVENTORY_ID')).getSheetByName(name); }
function sales_(name) { return SpreadsheetApp.openById(prop_('SALES_ID')).getSheetByName(name); }

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('Backend not set up. Run setup() in the Apps Script editor.');
  return v;
}

function readTable_(sheet) {
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(String);
  var col = {};
  headers.forEach(function (h, i) { col[h] = i; });
  var rows = values.slice(1).map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
  return { sheet: sheet, headers: headers, col: col, rows: rows };
}

function findRow_(t, key, val) {
  for (var i = 0; i < t.rows.length; i++) {
    if (String(t.rows[i][key]) === String(val)) return { rowNum: i + 2, data: t.rows[i] };
  }
  return null;
}

function writeRow_(t, rowNum, rec) {
  var current = t.sheet.getRange(rowNum, 1, 1, t.headers.length).getValues()[0];
  var next = t.headers.map(function (h, i) { return h in rec ? rec[h] : current[i]; });
  t.sheet.getRange(rowNum, 1, 1, next.length).setValues([next]);
}

// Reorder rows written in SCHEMA order to match the sheet's actual header order.
function alignRows_(sheet, schemaHeaders, rows) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  return rows.map(function (r) {
    return headers.map(function (h) {
      var i = schemaHeaders.indexOf(h);
      return i === -1 ? '' : r[i];
    });
  });
}

function cleanItem_(r) {
  return {
    id: String(r.id), sku: String(r.sku || ''), name: String(r.name || ''), category: String(r.category || ''),
    price: num_(r.price), cost: num_(r.cost), stock: num_(r.stock), low_stock: num_(r.low_stock),
    track_stock: truthy_(r.track_stock, true), color: String(r.color || ''),
  };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function round2_(n) { return Math.round(n * 100) / 100; }
function iso_(d) { return d instanceof Date ? d.toISOString() : String(d || ''); }
function truthy_(v, dflt) {
  if (v === '' || v === null || v === undefined) return dflt;
  if (typeof v === 'boolean') return v;
  return !/^(false|no|0)$/i.test(String(v).trim());
}
