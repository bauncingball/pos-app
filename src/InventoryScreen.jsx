import { useEffect, useMemo, useState } from 'react'
import * as api from './api.js'
import { Empty, Field, Sheet, fmtDate, money, stockState } from './ui.jsx'

const COLORS = ['#5b6b8c', '#c47a3d', '#d9763d', '#e0b84a', '#4f9a6b', '#4a90c2', '#8a5ac2', '#c2507a']
const FILTERS = [
  ['all', 'All'],
  ['low', 'Low stock'],
  ['out', 'Out of stock'],
]

export default function InventoryScreen({ items, setItems, settings, notify, reload, loading }) {
  const cur = settings.currency
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null) // item object, or {} for new

  const tracked = items.filter((i) => i.track_stock)
  const value = tracked.reduce((a, i) => a + Math.max(0, i.stock) * i.cost, 0)
  const lowCount = items.filter((i) => stockState(i) === 'low').length
  const outCount = items.filter((i) => stockState(i) === 'out').length

  const shown = useMemo(
    () =>
      items
        .filter((i) => filter === 'all' || stockState(i) === filter)
        .filter((i) => !query || `${i.name} ${i.sku} ${i.category}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [items, filter, query],
  )

  const upsert = (item) =>
    setItems((its) => (its.some((i) => i.id === item.id) ? its.map((i) => (i.id === item.id ? { ...i, ...item } : i)) : [...its, item]))

  return (
    <div className="page">
      <div className="stats">
        <div><small>Items</small><strong>{items.length}</strong></div>
        <div><small>Stock value (cost)</small><strong>{money(value, cur)}</strong></div>
        <div className={lowCount + outCount ? 'warn' : ''}><small>Low / out</small><strong>{lowCount} / {outCount}</strong></div>
      </div>

      <div className="toolbar">
        <input type="search" placeholder="Search name, SKU, category" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="icon-btn" onClick={reload} aria-label="Refresh">↻</button>
      </div>
      <div className="chips">
        {FILTERS.map(([id, label]) => (
          <button key={id} className={`chip ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty title={loading ? 'Loading…' : items.length ? 'Nothing matches' : 'No items yet'}>
          {!items.length && !loading && 'Tap + to add your first product.'}
        </Empty>
      ) : (
        <ul className="list">
          {shown.map((i) => {
            const st = stockState(i)
            return (
              <li key={i.id}>
                <button className="row" onClick={() => setEditing(i)}>
                  <span className="swatch sm" style={{ background: i.color || COLORS[0] }} />
                  <div className="row-main">
                    <strong>{i.name}</strong>
                    <small>{[i.sku, i.category, money(i.price, cur)].filter(Boolean).join(' · ')}</small>
                  </div>
                  <span className={`stock-pill ${st}`}>{i.track_stock ? i.stock : '—'}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <button className="fab" onClick={() => setEditing({})} aria-label="Add item">+</button>

      {editing && (
        <ItemEditor
          item={editing}
          items={items}
          cur={cur}
          notify={notify}
          onClose={() => setEditing(null)}
          onSaved={(it, close) => {
            upsert(it)
            setEditing(close ? null : it)
          }}
          onDeleted={(id) => {
            setItems((its) => its.filter((i) => i.id !== id))
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function ItemEditor({ item, items, cur, notify, onClose, onSaved, onDeleted }) {
  const isNew = !item.id
  const [form, setForm] = useState({
    name: '', sku: '', category: '', price: '', cost: '', stock: '', low_stock: '5', track_stock: true, color: COLORS[0],
    ...item,
  })
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('details')
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))]
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const save = async () => {
    setBusy(true)
    try {
      const saved = await api.saveItem({
        ...form,
        price: Number(form.price) || 0,
        cost: Number(form.cost) || 0,
        stock: Number(form.stock) || 0,
        low_stock: Number(form.low_stock) || 0,
      })
      notify(isNew ? `${saved.name} added` : 'Changes saved', 'success')
      onSaved(saved, isNew)
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!confirm(`Delete ${item.name}? Past sales keep their records.`)) return
    setBusy(true)
    try {
      await api.deleteItem(item.id)
      notify(`${item.name} deleted`, 'success')
      onDeleted(item.id)
    } catch (e) {
      notify(e.message, 'error')
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={isNew ? 'New item' : item.name}
      onClose={onClose}
      footer={
        tab === 'details' && (
          <>
            {!isNew && <button className="danger-btn" disabled={busy} onClick={remove}>Delete</button>}
            <button className="primary" disabled={busy || !form.name.trim()} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
          </>
        )
      }
    >
      {!isNew && (
        <div className="seg wide">
          {[['details', 'Details'], ['stock', 'Stock'], ['history', 'History']].map(([id, label]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
      )}

      {tab === 'details' && (
        <div className="form">
          <Field label="Name"><input value={form.name} onChange={set('name')} autoFocus={isNew} /></Field>
          <div className="two">
            <Field label="SKU / barcode"><input value={form.sku} onChange={set('sku')} /></Field>
            <Field label="Category">
              <input value={form.category} onChange={set('category')} list="cats" />
              <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
          </div>
          <div className="two">
            <Field label={`Price (${cur})`}><input inputMode="decimal" value={form.price} onChange={set('price')} /></Field>
            <Field label={`Cost (${cur})`}><input inputMode="decimal" value={form.cost} onChange={set('cost')} /></Field>
          </div>
          {Number(form.price) > 0 && Number(form.cost) > 0 && (
            <p className="hint">Margin: {Math.round(((form.price - form.cost) / form.price) * 100)}% ({money(form.price - form.cost, cur)} per unit)</p>
          )}
          <label className="check">
            <input type="checkbox" checked={form.track_stock} onChange={set('track_stock')} /> Track stock for this item
          </label>
          {form.track_stock && (
            <div className="two">
              {isNew && <Field label="Starting stock"><input inputMode="decimal" value={form.stock} onChange={set('stock')} /></Field>}
              <Field label="Low-stock alert at"><input inputMode="decimal" value={form.low_stock} onChange={set('low_stock')} /></Field>
            </div>
          )}
          <Field label="Tile color">
            <div className="colors">
              {COLORS.map((c) => (
                <button key={c} type="button" className={form.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setForm({ ...form, color: c })} aria-label={`Color ${c}`} />
              ))}
            </div>
          </Field>
        </div>
      )}

      {tab === 'stock' && <StockAdjust item={item} notify={notify} onSaved={onSaved} />}
      {tab === 'history' && <History item={item} />}
    </Sheet>
  )
}

const REASONS = [
  ['receive', 'Receive stock', 1],
  ['count', 'Stock count', 0],
  ['damage', 'Damaged', -1],
  ['loss', 'Lost / stolen', -1],
  ['adjustment', 'Other', 0],
]

function StockAdjust({ item, notify, onSaved }) {
  const [reason, setReason] = useState('receive')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const sign = REASONS.find((r) => r[0] === reason)[2]
  const n = Number(qty)

  // count = set to an exact number; +/- reasons take a positive quantity; Other takes a signed one
  const change = qty === '' ? 0 : reason === 'count' ? n - item.stock : sign ? sign * Math.abs(n) : n
  const after = item.stock + change

  if (!item.track_stock) return <Empty title="Stock tracking is off">Turn it on in Details to manage stock.</Empty>

  const submit = async () => {
    setBusy(true)
    try {
      const label = REASONS.find((r) => r[0] === reason)[1]
      const r = await api.adjustStock(item.id, change, label, note)
      notify(`Stock updated: ${r.stock}`, 'success')
      onSaved({ ...item, stock: r.stock })
      setQty('')
      setNote('')
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form">
      <div className="stock-now">
        <small>In stock</small>
        <strong>{item.stock}</strong>
      </div>
      <Field label="Reason">
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {REASONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Field>
      <Field
        label={reason === 'count' ? 'Counted quantity' : reason === 'adjustment' ? 'Change (use − to remove)' : 'Quantity'}
      >
        <input inputMode={reason === 'adjustment' ? 'text' : 'decimal'} value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
      </Field>
      <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Supplier, invoice #, etc." /></Field>
      {qty !== '' && isFinite(change) && (
        <p className="hint">{item.stock} → <strong>{after}</strong> ({change >= 0 ? '+' : ''}{change})</p>
      )}
      <button className="primary big" disabled={busy || !change || !isFinite(change)} onClick={submit}>
        {busy ? 'Saving…' : 'Update stock'}
      </button>
    </div>
  )
}

function History({ item }) {
  const [log, setLog] = useState(null)
  useEffect(() => {
    api.getStockLog(item.id).then(setLog).catch(() => setLog([]))
  }, [item.id, item.stock])
  if (!log) return <Empty title="Loading…" />
  if (!log.length) return <Empty title="No stock movements yet" />
  return (
    <ul className="list compact">
      {log.map((l, i) => (
        <li key={i} className="row static">
          <div className="row-main">
            <strong>{l.reason}{l.ref ? ` · #${l.ref}` : ''}</strong>
            <small>{fmtDate(l.timestamp)}{l.note ? ` · ${l.note}` : ''}</small>
          </div>
          <span className={Number(l.change) < 0 ? 'neg' : 'pos'}>{Number(l.change) > 0 ? '+' : ''}{l.change}</span>
          <small className="after">→ {l.stock_after}</small>
        </li>
      ))}
    </ul>
  )
}
