import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from './api.js'
import { Cell, Empty, Group, NavButton, Page, SearchField, Sheet } from './ui.jsx'
import { confirmDialog, fmtDate, fmtTime, money, moneyShort } from './lib.js'

export default function ReceiptsScreen({ settings, notify, reload, banner }) {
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

  const groups = useMemo(() => {
    const q = query.toLowerCase()
    const g = new Map()
    ;(sales || [])
      .filter((s) => !q || s.receipt_no.toLowerCase().includes(q) || s.lines.some((l) => l.name.toLowerCase().includes(q)))
      .forEach((s) => {
        const d = new Date(s.timestamp)
        const label = d.toDateString() === today ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
        g.set(label, [...(g.get(label) || []), s])
      })
    return [...g]
  }, [sales, query, today])

  const refund = async (s) => {
    const ok = await confirmDialog({
      title: `Refund ${money(s.total, cur)}?`,
      message: `Receipt #${s.receipt_no} will be marked as refunded and its items returned to stock.`,
      confirmLabel: 'Refund',
      destructive: true,
    })
    if (!ok) return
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
    <Page title="Receipts" banner={banner} right={<NavButton icon="refresh" label="Refresh" onClick={load} />}>
      <div className="stats">
        <div className="stat"><span>Today</span><strong>{moneyShort(todayTotal, cur)}</strong></div>
        <div className="stat"><span>Receipts</span><strong>{todays.length}</strong></div>
        <div className="stat"><span>Average</span><strong>{moneyShort(todays.length ? todayTotal / todays.length : 0, cur)}</strong></div>
      </div>

      <div className="toolbar">
        <SearchField value={query} onChange={setQuery} placeholder="Receipt Number or Item" />
      </div>

      {pending.length > 0 && (
        <Group footer={`These sales were made offline and will appear below once they upload.`}>
          <Cell title="Waiting to Sync" detail={pending.length} />
        </Group>
      )}

      {sales === null ? (
        <Empty title="Loading…" />
      ) : groups.length === 0 ? (
        <Empty icon="receipt" title={query ? 'No Results' : 'No Receipts'}>
          {query ? `Nothing matches “${query}”.` : 'Completed sales will appear here.'}
        </Empty>
      ) : (
        groups.map(([day, list]) => (
          <Group key={day} header={day}>
            {list.map((s) => (
              <Cell
                key={s.sale_id}
                title={money(s.total, cur)}
                subtitle={`#${s.receipt_no} · ${s.payment_method}`}
                detail={s.status === 'refunded' ? <span className="text-red">Refunded</span> : fmtTime(s.timestamp)}
                chevron
                onClick={() => setOpen(s)}
                className={s.status === 'refunded' ? 'refunded' : ''}
              />
            ))}
          </Group>
        ))
      )}

      {open && (
        <Sheet title={`#${open.receipt_no}`} onClose={() => setOpen(null)} left={null} right={<NavButton label="Done" bold onClick={() => setOpen(null)} />}>
          <div className="hero">
            <span>{fmtDate(open.timestamp)}</span>
            <strong className={open.status === 'refunded' ? 'struck' : ''}>{money(open.total, cur)}</strong>
            {open.status === 'refunded' && <em className="text-red">Refunded</em>}
          </div>
          <Group header="Items">
            {open.lines.map((l, i) => (
              <Cell key={i} title={l.name} subtitle={`${l.qty} × ${money(l.price, cur)}`} detail={money(l.line_total ?? l.qty * l.price, cur)} />
            ))}
          </Group>
          <Group header="Payment">
            <Cell title="Subtotal" detail={money(open.subtotal, cur)} />
            {open.discount > 0 && <Cell title="Discount" detail={`−${money(open.discount, cur)}`} />}
            <Cell className="total-cell" title="Total" detail={money(open.total, cur)} />
            <Cell title={open.payment_method} detail={money(open.tendered, cur)} />
            {open.change > 0 && <Cell title="Change" detail={money(open.change, cur)} />}
          </Group>
          {open.status !== 'refunded' && (
            <Group footer="Refunding returns these items to inventory.">
              <Cell className="action" tone="red" title={busy ? 'Refunding…' : 'Refund Sale'} onClick={() => refund(open)} disabled={busy} />
            </Group>
          )}
        </Sheet>
      )}
    </Page>
  )
}
