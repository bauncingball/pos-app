import { useEffect, useState } from 'react'

export const money = (n, cur = '₱') =>
  cur + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// For summary cards: whole numbers from 1,000, compact (₱1.2M) from 1,000,000.
export const moneyShort = (n, cur = '₱') => {
  const v = Number(n || 0)
  if (Math.abs(v) >= 1e6) return cur + v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })
  if (Math.abs(v) >= 1000) return cur + v.toLocaleString(undefined, { maximumFractionDigits: 0 })
  return money(v, cur)
}

export const fmtDate = (iso) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export const fmtTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

export const stockState = (it) => {
  if (!it.track_stock) return 'none'
  if (it.stock <= 0) return 'out'
  if (it.stock <= it.low_stock) return 'low'
  return 'ok'
}

export function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = (e) => setMatch(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return match
}

// Promise-based alert dialog, rendered by <DialogHost /> in App.
let showDialog = null
export const subscribeDialog = (fn) => {
  showDialog = fn
  return () => {
    showDialog = null
  }
}
export const confirmDialog = (opts) =>
  new Promise((resolve) => (showDialog ? showDialog({ ...opts, resolve }) : resolve(window.confirm(opts.title))))
