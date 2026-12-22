import { useEffect, useMemo, useState } from 'react'
import * as api from './api.js'
import { Cell, Empty, Group, InputCell, NavButton, Page, SearchField, Segmented, Sheet, Switch } from './ui.jsx'
import { confirmDialog, fmtDate, initials, money, moneyShort, stockState } from './lib.js'

// Tile colors in the spirit of the iOS system palette.
const COLORS = ['#8e8e93', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#a2845e']

export default function InventoryScreen({ items, setItems, settings, notify, reload, loading, banner }) {
  const cur = settings.currency
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null) // item, or {} for new

  const value = items.filter((i) => i.track_stock).reduce((a, i) => a + Math.max(0, i.stock) * i.cost, 0)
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
    <Page title="Inventory" banner={banner} left={<NavButton icon="refresh" label="Refresh" onClick={reload} />} right={<NavButton icon="plus" label="Add Item" onClick={() => setEditing({})} />}>
      <div className="stats">
        <div className="stat"><span>Items</span><strong>{items.length}</strong></div>
        <div className="stat"><span>Stock Value</span><strong>{moneyShort(value, cur)}</strong></div>
        <div className={`stat ${lowCount + outCount ? 'needs' : ''}`}><span>Needs Restock</span><strong>{lowCount + outCount}</strong></div>
      </div>

      <div className="toolbar">
        <SearchField value={query} onChange={setQuery} placeholder="Name, SKU or Category" />
      </div>
      <div className="toolbar">
        <Segmented
          className="full"
          options={[['all', 'All'], ['low', `Low${lowCount ? ` (${lowCount})` : ''}`], ['out', `Out${outCount ? ` (${outCount})` : ''}`]]}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {shown.length === 0 ? (
        <Empty icon="box" title={loading ? 'Loading…' : items.length ? 'No Results' : 'No Items'}>
          {!loading && (items.length ? 'Try a different search or filter.' : 'Tap + to add your first product.')}
        </Empty>
      ) : (
        <Group footer={`${shown.length} item${shown.length === 1 ? '' : 's'}`}>
          {shown.map((i) => {
            const st = stockState(i)
            return (
              <Cell
                key={i.id}
                icon={<span className="swatch sm" style={{ '--c': i.color || COLORS[0] }}>{initials(i.name)}</span>}
                title={i.name}
                subtitle={[money(i.price, cur), i.category, i.sku].filter(Boolean).join(' · ')}
                detail={<span className={`stock-badge ${st}`}>{i.track_stock ? i.stock : '—'}</span>}
                chevron
                onClick={() => setEditing(i)}
              />
            )
          })}
        </Group>
      )}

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
    </Page>
  )
}

function ItemEditor({ item, items, cur, notify, onClose, onSaved, onDeleted }) {
  const isNew = !item.id
  const [form, setForm] = useState({
    name: '', sku: '', category: '', price: '', cost: '', stock: '', low_stock: '5', track_stock: true, color: COLORS[6],
    ...item,
  })
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('details')
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))]
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const price = Number(form.price) || 0
  const cost = Number(form.cost) || 0

  const save = async () => {
    setBusy(true)
    try {
      const saved = await api.saveItem({
        ...form,
        name: form.name.trim(),
        price,
        cost,
        stock: Number(form.stock) || 0,
        low_stock: Number(form.low_stock) || 0,
      })
      notify(isNew ? `${saved.name} added` : 'Changes saved', 'success')
      onSaved(saved, true)
    } catch (e) {
      notify(e.message, 'error')
      setBusy(false)
    }
  }

  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete “${item.name}”?`,
      message: 'It will be removed from the Sale screen. Past receipts keep their records.',
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!ok) return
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
      title={isNew ? 'New Item' : item.name}
      onClose={onClose}
      left={<NavButton label={tab === 'details' ? 'Cancel' : 'Close'} onClick={onClose} />}
      right={tab === 'details' && <NavButton label={busy ? 'Saving…' : isNew ? 'Add' : 'Save'} bold onClick={save} disabled={busy || !form.name.trim()} />}
    >
      {!isNew && (
        <div className="toolbar">
          <Segmented className="full" options={[['details', 'Details'], ['stock', 'Stock'], ['history', 'History']]} value={tab} onChange={setTab} />
        </div>
      )}

      {tab === 'details' && (
        <>
          <div className="preview">
            <span className="swatch lg" style={{ '--c': form.color }}>{initials(form.name || '?')}</span>
          </div>
          <Group>
            <InputCell label="Name">
              <input className="cell-input" value={form.name} onChange={set('name')} placeholder="Required" autoFocus={isNew} />
            </InputCell>
            <InputCell label="Category">
              <input className="cell-input" value={form.category} onChange={set('category')} list="cats" placeholder="None" />
              <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </InputCell>
            <InputCell label="SKU">
              <input className="cell-input" value={form.sku} onChange={set('sku')} placeholder="Optional" autoCapitalize="characters" />
            </InputCell>
          </Group>

          <Group
            header="Pricing"
            footer={price > 0 && cost > 0 ? `Margin ${Math.round(((price - cost) / price) * 100)}% · ${money(price - cost, cur)} profit per unit` : 'Cost is used to calculate margin and stock value.'}
          >
            <InputCell label="Price">
              <input className="cell-input" inputMode="decimal" value={form.price} onChange={set('price')} placeholder={`${cur}0.00`} />
            </InputCell>
            <InputCell label="Cost">
              <input className="cell-input" inputMode="decimal" value={form.cost} onChange={set('cost')} placeholder={`${cur}0.00`} />
            </InputCell>
          </Group>

          <Group header="Inventory" footer={form.track_stock ? 'You’ll be alerted when stock falls to this level.' : 'Stock won’t be counted for this item.'}>
            <Cell title="Track Stock">
              <Switch checked={form.track_stock} onChange={(v) => setForm({ ...form, track_stock: v })} label="Track stock" />
            </Cell>
            {form.track_stock && isNew && (
              <InputCell label="Starting Stock">
                <input className="cell-input" inputMode="decimal" value={form.stock} onChange={set('stock')} placeholder="0" />
              </InputCell>
            )}
            {form.track_stock && (
              <InputCell label="Low Stock Alert">
                <input className="cell-input" inputMode="decimal" value={form.low_stock} onChange={set('low_stock')} placeholder="0" />
              </InputCell>
            )}
          </Group>

          <Group header="Color">
            <div className="cell colors">
              {COLORS.map((c) => (
                <button key={c} type="button" className={form.color === c ? 'on' : ''} style={{ '--c': c }} onClick={() => setForm({ ...form, color: c })} aria-label={`Color ${c}`} />
              ))}
            </div>
          </Group>

          {!isNew && (
            <Group>
              <Cell className="action" tone="red" title="Delete Item" onClick={remove} disabled={busy} />
            </Group>
          )}
        </>
      )}

      {tab === 'stock' && <StockAdjust item={item} notify={notify} onSaved={onSaved} />}
      {tab === 'history' && <History item={item} />}
    </Sheet>
  )
}

const REASONS = [
  ['receive', 'Receive Stock', 1],
  ['count', 'Stock Count', 0],
  ['damage', 'Damaged', -1],
  ['loss', 'Lost or Stolen', -1],
  ['adjustment', 'Other', 0],
]

function StockAdjust({ item, notify, onSaved }) {
  const [reason, setReason] = useState('receive')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [, label, sign] = REASONS.find((r) => r[0] === reason)
  const n = Number(qty)

  // Stock Count sets an exact number; +/- reasons take a positive quantity; Other takes a signed one.
  const change = qty === '' ? 0 : reason === 'count' ? n - item.stock : sign ? sign * Math.abs(n) : n
  const valid = isFinite(change) && change !== 0

  if (!item.track_stock) return <Empty icon="box" title="Stock Tracking Is Off">Turn on Track Stock in Details to manage stock.</Empty>

  const submit = async () => {
    setBusy(true)
    try {
      const r = await api.adjustStock(item.id, change, label, note)
      notify(`Stock updated to ${r.stock}`, 'success')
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
    <>
      <div className="hero">
        <span>In Stock</span>
        <strong>{valid ? <>{item.stock} <small className="arrow">→</small> {item.stock + change}</> : item.stock}</strong>
        {valid && <em className={change > 0 ? 'text-green' : 'text-red'}>{change > 0 ? '+' : ''}{change}</em>}
      </div>
      <Group>
        <InputCell label="Reason">
          <select className="cell-input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </InputCell>
        <InputCell label={reason === 'count' ? 'Counted' : 'Quantity'}>
          <input
            className="cell-input"
            inputMode={reason === 'adjustment' ? 'text' : 'decimal'}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder={reason === 'adjustment' ? 'e.g. −3 or 5' : '0'}
            autoFocus
          />
        </InputCell>
        <InputCell label="Note">
          <input className="cell-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </InputCell>
      </Group>
      <div className="toolbar">
        <button type="button" className="btn-filled large" disabled={busy || !valid} onClick={submit}>
          {busy ? 'Updating…' : 'Update Stock'}
        </button>
      </div>
    </>
  )
}

function History({ item }) {
  const [log, setLog] = useState(null)
  useEffect(() => {
    api.getStockLog(item.id).then(setLog).catch(() => setLog([]))
  }, [item.id, item.stock])
  if (!log) return <Empty title="Loading…" />
  if (!log.length) return <Empty icon="tray" title="No History">Stock changes will appear here.</Empty>
  return (
    <Group>
      {log.map((l, i) => (
        <Cell
          key={i}
          title={`${l.reason}${l.ref ? ` · #${l.ref}` : ''}`}
          subtitle={`${fmtDate(l.timestamp)}${l.note ? ` · ${l.note}` : ''}`}
          detail={
            <span className="history-detail">
              <b className={Number(l.change) < 0 ? 'text-red' : 'text-green'}>{Number(l.change) > 0 ? '+' : ''}{l.change}</b>
              <small>{l.stock_after} left</small>
            </span>
          }
        />
      ))}
    </Group>
  )
}
