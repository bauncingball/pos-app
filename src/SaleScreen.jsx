import { useMemo, useState } from 'react'
import * as api from './api.js'
import Icon from './Icon.jsx'
import { Cell, Empty, Group, InputCell, NavButton, Page, SearchField, Segmented, Sheet, Stepper } from './ui.jsx'
import { confirmDialog, initials, money, stockState, useMedia } from './lib.js'

const METHODS = ['Cash', 'Card', 'GCash', 'Other']

export default function SaleScreen({ items, setItems, settings, notify, loading, setPending, banner }) {
  const cur = settings.currency
  const wide = useMedia('(min-width: 820px)')
  const [lines, setLines] = useState([])
  const [discount, setDiscount] = useState({ type: '%', value: '' })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [sheet, setSheet] = useState(null) // ticket | pay | done
  const [receipt, setReceipt] = useState(null)

  const categories = useMemo(
    () => ['All', ...[...new Set(items.map((i) => i.category).filter(Boolean))].sort()],
    [items],
  )
  const shown = items.filter(
    (i) =>
      (category === 'All' || i.category === category) &&
      (!query || `${i.name} ${i.sku}`.toLowerCase().includes(query.toLowerCase())),
  )

  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0)
  const dv = Number(discount.value) || 0
  const discountAmt = Math.min(subtotal, discount.type === '%' ? (subtotal * Math.min(dv, 100)) / 100 : dv)
  const total = Math.round((subtotal - discountAmt) * 100) / 100
  const count = lines.reduce((s, l) => s + l.qty, 0)

  const add = (it) => {
    const inTicket = lines.find((l) => l.item_id === it.id)?.qty || 0
    if (it.track_stock && inTicket + 1 > it.stock) notify(`Only ${Math.max(0, it.stock)} ${it.name} in stock`, 'warn')
    setLines((ls) =>
      ls.some((l) => l.item_id === it.id)
        ? ls.map((l) => (l.item_id === it.id ? { ...l, qty: l.qty + 1 } : l))
        : [...ls, { item_id: it.id, sku: it.sku, name: it.name, price: it.price, qty: 1 }],
    )
  }
  const setQty = (id, qty) =>
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.item_id !== id) : ls.map((l) => (l.item_id === id ? { ...l, qty } : l))))

  const reset = () => {
    setLines([])
    setDiscount({ type: '%', value: '' })
  }
  const askClear = async () => {
    if (await confirmDialog({ title: 'Clear Ticket?', message: 'All items will be removed from this ticket.', confirmLabel: 'Clear', destructive: true })) reset()
  }

  const complete = async (method, tendered) => {
    const sale = {
      sale_id: api.uid(),
      timestamp: new Date().toISOString(),
      lines: lines.map(({ item_id, sku, name, price, qty }) => ({ item_id, sku, name, price, qty })),
      discount: Math.round(discountAmt * 100) / 100,
      payment_method: method,
      tendered: method === 'Cash' ? tendered : total,
    }
    const r = await api.createSale(sale)
    if (r.stock) {
      setItems((its) => its.map((i) => (i.id in r.stock ? { ...i, stock: r.stock[i.id] } : i)))
    } else {
      // queued offline: reflect the sale in local stock counts
      setItems((its) =>
        its.map((i) => {
          const l = sale.lines.find((x) => x.item_id === i.id)
          return l && i.track_stock ? { ...i, stock: i.stock - l.qty } : i
        }),
      )
      setPending(api.pendingSales().length)
      notify('Saved offline. It will sync automatically.', 'warn')
    }
    setReceipt({ ...r, lines: sale.lines, subtotal, discount: sale.discount, total, payment_method: method, tendered: sale.tendered, change: Math.max(0, sale.tendered - total) })
    reset()
    setSheet('done')
  }

  const ticket = (
    <TicketBody
      lines={lines} cur={cur} subtotal={subtotal} discount={discount} setDiscount={setDiscount}
      discountAmt={discountAmt} total={total} setQty={setQty}
    />
  )
  const charge = (
    <button type="button" className="btn-filled large" disabled={!lines.length} onClick={() => setSheet('pay')}>
      Charge {money(total, cur)}
    </button>
  )

  return (
    <div className="sale">
      <Page title={settings.storeName || 'Sale'} banner={banner} className="catalog">
        <div className="toolbar">
          <SearchField value={query} onChange={setQuery} placeholder="Search Items" />
        </div>
        {categories.length > 2 && (
          <div className="chips">
            {categories.map((c) => (
              <button key={c} type="button" className={`chip ${c === category ? 'on' : ''}`} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
        )}
        {shown.length === 0 ? (
          <Empty icon="box" title={loading ? 'Loading Items…' : items.length ? 'No Results' : 'No Items'}>
            {!loading && (items.length ? `No items match “${query}”.` : 'Add products in the Inventory tab.')}
          </Empty>
        ) : (
          <div className="grid">
            {shown.map((it) => {
              const st = stockState(it)
              const qty = lines.find((l) => l.item_id === it.id)?.qty
              return (
                <button key={it.id} type="button" className={`tile ${st}`} onClick={() => add(it)}>
                  <span className="swatch" style={{ '--c': it.color || '#8e8e93' }}>{initials(it.name)}</span>
                  <span className="tile-name">{it.name}</span>
                  <span className="tile-meta">
                    <span className="tile-price">{money(it.price, cur)}</span>
                    {it.track_stock && <span className="tile-stock">{st === 'out' ? 'Out' : it.stock}</span>}
                  </span>
                  {qty && <span className="tile-qty">{qty}</span>}
                </button>
              )
            })}
          </div>
        )}
      </Page>

      {wide && (
        <aside className="ticket-pane">
          <header className="pane-head">
            <h2>Ticket</h2>
            {lines.length > 0 && <NavButton label="Clear" tone="red" onClick={askClear} />}
          </header>
          <div className="pane-body">{ticket}</div>
          <footer className="pane-foot">{charge}</footer>
        </aside>
      )}

      {!wide && count > 0 && !sheet && (
        <button type="button" className="ticket-bar" onClick={() => setSheet('ticket')}>
          <span className="ticket-count">{count}</span>
          <span>View Ticket</span>
          <strong>{money(total, cur)}</strong>
        </button>
      )}

      {sheet === 'ticket' && !wide && (
        <Sheet
          title="Ticket"
          onClose={() => setSheet(null)}
          left={<NavButton label="Close" onClick={() => setSheet(null)} />}
          right={lines.length > 0 && <NavButton label="Clear" tone="red" onClick={askClear} />}
          footer={charge}
        >
          {ticket}
        </Sheet>
      )}
      {sheet === 'pay' && <PaymentSheet total={total} cur={cur} onBack={() => setSheet(wide ? null : 'ticket')} onPay={complete} />}
      {sheet === 'done' && receipt && (
        <DoneSheet r={receipt} cur={cur} onNew={() => { setReceipt(null); setSheet(null) }} />
      )}
    </div>
  )
}

function TicketBody({ lines, cur, subtotal, discount, setDiscount, discountAmt, total, setQty }) {
  if (!lines.length) return <Empty icon="cart" title="No Items">Tap items to add them to the ticket.</Empty>
  return (
    <>
      <Group>
        {lines.map((l) => (
          <div key={l.item_id} className="cell line-cell">
            <span className="cell-text">
              <span className="cell-title">{l.name}</span>
              <span className="cell-sub">{l.qty} × {money(l.price, cur)}</span>
            </span>
            <span className="line-trail">
              <span className="line-total">{money(l.qty * l.price, cur)}</span>
              <Stepper value={l.qty} onChange={(q) => setQty(l.item_id, q)} />
            </span>
          </div>
        ))}
      </Group>
      <Group>
        <div className="cell discount-cell">
          <span className="cell-title">Discount</span>
          <Segmented
            className="mini"
            options={[['%', '%'], ['amt', cur]]}
            value={discount.type}
            onChange={(type) => setDiscount({ ...discount, type })}
          />
          <input
            className="cell-input"
            inputMode="decimal"
            placeholder="0"
            value={discount.value}
            onChange={(e) => setDiscount({ ...discount, value: e.target.value.replace(/[^\d.]/g, '') })}
            aria-label="Discount value"
          />
        </div>
      </Group>
      <Group>
        <Cell title="Subtotal" detail={money(subtotal, cur)} />
        {discountAmt > 0 && <Cell title="Discount" detail={`−${money(discountAmt, cur)}`} />}
        <Cell className="total-cell" title="Total" detail={money(total, cur)} />
      </Group>
    </>
  )
}

function PaymentSheet({ total, cur, onBack, onPay }) {
  const [method, setMethod] = useState('Cash')
  const [cash, setCash] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tendered = cash === '' ? total : Number(cash)
  const short = method === 'Cash' && tendered < total
  const quick = [...new Set([total, ...[100, 500, 1000].map((d) => Math.ceil(total / d) * d)])].slice(0, 4)

  const pay = async () => {
    setBusy(true)
    setError('')
    try {
      await onPay(method, tendered)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <Sheet
      title="Payment"
      onClose={() => !busy && onBack()}
      left={<NavButton label="Back" onClick={onBack} disabled={busy} />}
      footer={
        <button type="button" className="btn-filled large" disabled={short || busy} onClick={pay}>
          {busy ? 'Processing…' : 'Complete Sale'}
        </button>
      }
    >
      <div className="hero">
        <span>Amount Due</span>
        <strong>{money(total, cur)}</strong>
      </div>
      <div className="toolbar spaced">
        <Segmented className="full" options={METHODS.map((m) => [m, m])} value={method} onChange={setMethod} />
      </div>
      {method === 'Cash' && (
        <>
          <Group>
            <InputCell label="Cash Received">
              <input
                className="cell-input"
                inputMode="decimal"
                placeholder={total.toFixed(2)}
                value={cash}
                onChange={(e) => setCash(e.target.value.replace(/[^\d.]/g, ''))}
                autoFocus
              />
            </InputCell>
            <Cell
              title={short ? 'Remaining' : 'Change'}
              tone={short ? 'red' : 'green'}
              detail={money(Math.abs(tendered - total), cur)}
            />
          </Group>
          <div className="quick">
            {quick.map((q) => (
              <button key={q} type="button" className={`btn-tinted ${Number(cash || total) === q ? 'on' : ''}`} onClick={() => setCash(String(q))}>
                {q === total ? 'Exact' : money(q, cur).replace(/\.00$/, '')}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
    </Sheet>
  )
}

function DoneSheet({ r, cur, onNew }) {
  return (
    <Sheet
      title=""
      onClose={onNew}
      left={null}
      right={<NavButton label="Done" bold onClick={onNew} />}
      footer={<button type="button" className="btn-filled large" onClick={onNew}>New Sale</button>}
    >
      <div className="success">
        <span className={`success-mark ${r.queued ? 'queued' : ''}`}>
          <Icon name={r.queued ? 'tray' : 'check'} size={40} strokeWidth={2.6} />
        </span>
        <h2>{r.queued ? 'Saved Offline' : 'Sale Complete'}</h2>
        <p>{r.receipt_no === 'PENDING' ? 'Receipt number assigned when synced' : `Receipt #${r.receipt_no}`}</p>
      </div>
      {r.payment_method === 'Cash' && r.change > 0 && (
        <div className="hero compact">
          <span>Change Due</span>
          <strong>{money(r.change, cur)}</strong>
        </div>
      )}
      <Group>
        {r.lines.map((l) => (
          <Cell key={l.item_id} title={l.name} subtitle={`${l.qty} × ${money(l.price, cur)}`} detail={money(l.qty * l.price, cur)} />
        ))}
      </Group>
      <Group>
        {r.discount > 0 && <Cell title="Discount" detail={`−${money(r.discount, cur)}`} />}
        <Cell className="total-cell" title="Total" detail={money(r.total, cur)} />
        <Cell title={r.payment_method} detail={money(r.tendered, cur)} />
      </Group>
    </Sheet>
  )
}
