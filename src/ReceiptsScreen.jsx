import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from './api.js'
import { Empty, Sheet, fmtDate, money } from './ui.jsx'

export default function ReceiptsScreen({ settings, notify, reload }) {
  const cur = settings.currency
  const [sales, setSales] = useState(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const pending = api.pendingSales()

  const load = useCallback(async () => {
    try {
      setSales(await api.getSales())
    } catch (e) {
      notify(e.message, 'error')
      setSales([])
    }
  }, [notify])

  useEffect(() => {
    load()
  }, [load])

  const today = new Date().toDateString()
  const todays = (sales || []).filter((s) => s.status !== 'refunded' && new Date(s.timestamp).toDateString() === today)
  const todayTotal = todays.reduce((a, s) => a + s.total, 0)

  const shown = useMemo(() => {
    const q = query.toLowerCase()
    return (sales || []).filter(
      (s) => !q || s.receipt_no.toLowerCase().includes(q) || s.lines.some((l) => l.name.toLowerCase().includes(q)),
    )
  }, [sales, query])

  const groups = useMemo(() => {
    const g = new Map()
    shown.forEach((s) => {
      const d = new Date(s.timestamp).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
      g.set(d, [...(g.get(d) || []), s])
    })
    return [...g]
  }, [shown])

  const refund = async (s) => {
    if (!confirm(`Refund receipt #${s.receipt_no} for ${money(s.total, cur)}? Items go back into stock.`)) return
    setBusy(true)
    try {
      await api.refundSale(s.sale_id)
      notify(`Receipt #${s.receipt_no} refunded`, 'success')
      setOpen(null)
      await load()
      reload()
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="stats">
        <div><small>Today's sales</small><strong>{money(todayTotal, cur)}</strong></div>
        <div><small>Receipts today</small><strong>{todays.length}</strong></div>
        <div><small>Avg. sale</small><strong>{money(todays.length ? todayTotal / todays.length : 0, cur)}</strong></div>
      </div>

      <div className="toolbar">
        <input type="search" placeholder="Search receipt # or item" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="icon-btn" onClick={load} aria-label="Refresh">↻</button>
      </div>

      {pending.length > 0 && (
        <p className="notice">{pending.length} sale{pending.length > 1 ? 's are' : ' is'} waiting to sync and will appear here once online.</p>
      )}

      {sales === null ? (
        <Empty title="Loading receipts…" />
      ) : shown.length === 0 ? (
        <Empty title="No receipts yet">Completed sales will show up here.</Empty>
      ) : (
        groups.map(([day, list]) => (
          <section key={day}>
            <h3 className="group-title">{day}</h3>
            <ul className="list">
              {list.map((s) => (
                <li key={s.sale_id}>
                  <button className="row" onClick={() => setOpen(s)}>
                    <div className="row-main">
                      <strong>{money(s.total, cur)}</strong>
                      <small>#{s.receipt_no} · {s.payment_method} · {new Date(s.timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small>
                    </div>
                    {s.status === 'refunded' && <span className="badge err">Refunded</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {open && (
        <Sheet
          title={`Receipt #${open.receipt_no}`}
          onClose={() => setOpen(null)}
          footer={
            open.status !== 'refunded' && (
              <button className="danger-btn big" disabled={busy} onClick={() => refund(open)}>
                {busy ? 'Refunding…' : 'Refund'}
              </button>
            )
          }
        >
          <div className="receipt-card">
            <div className="receipt-head">
              <span>{fmtDate(open.timestamp)}</span>
              {open.status === 'refunded' && <span className="badge err">Refunded</span>}
            </div>
            {open.lines.map((l, i) => (
              <div key={i} className="rline">
                <span>{l.qty} × {l.name}</span>
                <span>{money(l.line_total ?? l.qty * l.price, cur)}</span>
              </div>
            ))}
            <div className="rline muted"><span>Subtotal</span><span>{money(open.subtotal, cur)}</span></div>
            {open.discount > 0 && <div className="rline muted"><span>Discount</span><span>−{money(open.discount, cur)}</span></div>}
            <div className="rline grand"><span>Total</span><span>{money(open.total, cur)}</span></div>
            <div className="rline muted"><span>{open.payment_method}</span><span>{money(open.tendered, cur)}</span></div>
            {open.change > 0 && <div className="rline muted"><span>Change</span><span>{money(open.change, cur)}</span></div>}
          </div>
        </Sheet>
      )}
    </div>
  )
}
