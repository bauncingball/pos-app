import { useMemo, useState } from 'react'
import * as api from './api.js'
import { Empty, initials, money, stockState } from './ui.jsx'

const METHODS = ['Cash', 'Card', 'GCash', 'Other']

export default function SaleScreen({ items, setItems, settings, notify, loading, setPending }) {
  const cur = settings.currency
  const [lines, setLines] = useState([])
  const [discount, setDiscount] = useState({ type: '%', value: '' })
  const [view, setView] = useState('items') // items | ticket | pay | done
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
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
    if (it.track_stock && inTicket + 1 > it.stock) notify(`Only ${it.stock} ${it.name} left in stock`, 'warn')
    setLines((ls) =>
      ls.some((l) => l.item_id === it.id)
        ? ls.map((l) => (l.item_id === it.id ? { ...l, qty: l.qty + 1 } : l))
        : [...ls, { item_id: it.id, sku: it.sku, name: it.name, price: it.price, qty: 1 }],
    )
  }
  const setQty = (id, qty) =>
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.item_id !== id) : ls.map((l) => (l.item_id === id ? { ...l, qty } : l))))

  const clear = () => {
    setLines([])
    setDiscount({ type: '%', value: '' })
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
      // queued offline: reflect the sale in the local stock counts
      setItems((its) =>
        its.map((i) => {
          const l = sale.lines.find((x) => x.item_id === i.id)
          return l && i.track_stock ? { ...i, stock: i.stock - l.qty } : i
        }),
      )
      setPending(api.pendingSales().length)
      notify('No connection. Sale saved and will sync automatically.', 'warn')
    }
    setReceipt({
      ...r,
      lines: sale.lines,
      subtotal,
      discount: sale.discount,
      total,
      payment_method: method,
      tendered: sale.tendered,
      change: Math.max(0, sale.tendered - total),
    })
    clear()
    setView('done')
  }

  if (view === 'pay') return <Payment total={total} cur={cur} onBack={() => setView('ticket')} onPay={complete} />
  if (view === 'done' && receipt)
    return <Done r={receipt} cur={cur} onNew={() => { setReceipt(null); setView('items') }} />

  const ticket = (
    <Ticket
      lines={lines}
      cur={cur}
      subtotal={subtotal}
      discount={discount}
      setDiscount={setDiscount}
      discountAmt={discountAmt}
      total={total}
      setQty={setQty}
      clear={clear}
      onCharge={() => setView('pay')}
      onBack={() => setView('items')}
    />
  )

  return (
    <div className={`sale ${view === 'ticket' ? 'show-ticket' : ''}`}>
      <section className="catalog">
        <div className="toolbar">
          <input type="search" placeholder="Search items or SKU" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="chips">
          {categories.map((c) => (
            <button key={c} className={`chip ${c === category ? 'on' : ''}`} onClick={() => setCategory(c)}>{c}</button>
          ))}
        </div>
        {shown.length === 0 ? (
          <Empty title={loading ? 'Loading items…' : items.length ? 'No matching items' : 'No items yet'}>
            {!loading && !items.length && 'Add products in the Inventory tab.'}
          </Empty>
        ) : (
          <div className="grid">
            {shown.map((it) => {
              const st = stockState(it)
              const qty = lines.find((l) => l.item_id === it.id)?.qty
              return (
                <button key={it.id} className={`tile ${st}`} onClick={() => add(it)}>
                  <span className="swatch" style={{ background: it.color || '#5b6b8c' }}>{initials(it.name)}</span>
                  <span className="tile-name">{it.name}</span>
                  <span className="tile-price">{money(it.price, cur)}</span>
                  {it.track_stock && <span className="tile-stock">{st === 'out' ? 'Out of stock' : `${it.stock} left`}</span>}
                  {qty && <span className="tile-qty">{qty}</span>}
                </button>
              )
            })}
          </div>
        )}
        {count > 0 && (
          <button className="ticket-bar" onClick={() => setView('ticket')}>
            <span>Ticket · {count} item{count > 1 ? 's' : ''}</span>
            <strong>{money(total, cur)}</strong>
          </button>
        )}
      </section>
      <aside className="ticket-pane">{ticket}</aside>
    </div>
  )
}

function Ticket({ lines, cur, subtotal, discount, setDiscount, discountAmt, total, setQty, clear, onCharge, onBack }) {
  return (
    <div className="ticket">
      <header className="ticket-head">
        <button className="icon-btn only-phone" onClick={onBack} aria-label="Back">←</button>
        <h2>Ticket</h2>
        {lines.length > 0 && <button className="link danger" onClick={clear}>Clear</button>}
      </header>
      {lines.length === 0 ? (
        <Empty title="Ticket is empty">Tap items to add them.</Empty>
      ) : (
        <>
          <ul className="lines">
            {lines.map((l) => (
              <li key={l.item_id}>
                <div className="line-main">
                  <span>{l.name}</span>
                  <small>{money(l.price, cur)} each</small>
                </div>
                <div className="stepper">
                  <button onClick={() => setQty(l.item_id, l.qty - 1)} aria-label="Decrease">−</button>
                  <input
                    inputMode="numeric"
                    value={l.qty}
                    onChange={(e) => setQty(l.item_id, Math.max(0, parseInt(e.target.value, 10) || 0))}
                  />
                  <button onClick={() => setQty(l.item_id, l.qty + 1)} aria-label="Increase">+</button>
                </div>
                <span className="line-total">{money(l.qty * l.price, cur)}</span>
              </li>
            ))}
          </ul>
          <div className="totals">
            <div><span>Subtotal</span><span>{money(subtotal, cur)}</span></div>
            <div className="discount-row">
              <span>Discount</span>
              <div className="seg">
                {['%', cur].map((t) => (
                  <button key={t} className={(discount.type === '%') === (t === '%') ? 'on' : ''} onClick={() => setDiscount({ ...discount, type: t === '%' ? '%' : 'amt' })}>{t}</button>
                ))}
              </div>
              <input
                inputMode="decimal"
                placeholder="0"
                value={discount.value}
                onChange={(e) => setDiscount({ ...discount, value: e.target.value.replace(/[^\d.]/g, '') })}
              />
            </div>
            {discountAmt > 0 && <div className="muted"><span></span><span>−{money(discountAmt, cur)}</span></div>}
            <div className="grand"><span>Total</span><span>{money(total, cur)}</span></div>
          </div>
        </>
      )}
      <button className="primary big" disabled={!lines.length} onClick={onCharge}>
        Charge {money(total, cur)}
      </button>
    </div>
  )
}

function Payment({ total, cur, onBack, onPay }) {
  const [method, setMethod] = useState('Cash')
  const [cash, setCash] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tendered = cash === '' ? total : Number(cash)
  const short = method === 'Cash' && tendered < total
  const quick = [...new Set([total, ...[50, 100, 500, 1000].map((d) => Math.ceil(total / d) * d)])].slice(0, 4)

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
    <div className="pay">
      <header className="ticket-head">
        <button className="icon-btn" onClick={onBack} aria-label="Back" disabled={busy}>←</button>
        <h2>Payment</h2>
      </header>
      <div className="pay-total">
        <small>Amount due</small>
        <strong>{money(total, cur)}</strong>
      </div>
      <div className="methods">
        {METHODS.map((m) => (
          <button key={m} className={method === m ? 'on' : ''} onClick={() => setMethod(m)}>{m}</button>
        ))}
      </div>
      {method === 'Cash' && (
        <div className="cash">
          <label className="field">
            <span>Cash received</span>
            <input inputMode="decimal" placeholder={total.toFixed(2)} value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d.]/g, ''))} autoFocus />
          </label>
          <div className="quick">
            {quick.map((q) => (
              <button key={q} onClick={() => setCash(String(q))}>{q === total ? 'Exact' : money(q, cur)}</button>
            ))}
          </div>
          <div className={`change ${short ? 'bad' : ''}`}>
            {short ? `Short by ${money(total - tendered, cur)}` : `Change: ${money(tendered - total, cur)}`}
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary big" disabled={short || busy} onClick={pay}>
        {busy ? 'Saving…' : 'Complete sale'}
      </button>
    </div>
  )
}

function Done({ r, cur, onNew }) {
  return (
    <div className="done">
      <div className="done-check" aria-hidden>✓</div>
      <h2>{r.queued ? 'Sale saved offline' : 'Sale complete'}</h2>
      {r.payment_method === 'Cash' && r.change > 0 && (
        <p className="done-change">Change <strong>{money(r.change, cur)}</strong></p>
      )}
      <div className="receipt-card">
        <div className="receipt-head">
          <span>{r.receipt_no === 'PENDING' ? 'Receipt number pending sync' : `Receipt #${r.receipt_no}`}</span>
        </div>
        {r.lines.map((l) => (
          <div key={l.item_id} className="rline">
            <span>{l.qty} × {l.name}</span>
            <span>{money(l.qty * l.price, cur)}</span>
          </div>
        ))}
        {r.discount > 0 && <div className="rline muted"><span>Discount</span><span>−{money(r.discount, cur)}</span></div>}
        <div className="rline grand"><span>Total</span><span>{money(r.total, cur)}</span></div>
        <div className="rline muted"><span>{r.payment_method}</span><span>{money(r.tendered, cur)}</span></div>
      </div>
      <button className="primary big" onClick={onNew}>New sale</button>
    </div>
  )
}
