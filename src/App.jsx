import { useCallback, useEffect, useState } from 'react'
import * as api from './api.js'
import SaleScreen from './SaleScreen.jsx'
import ReceiptsScreen from './ReceiptsScreen.jsx'
import InventoryScreen from './InventoryScreen.jsx'
import SettingsScreen from './SettingsScreen.jsx'
import Icon from './Icon.jsx'
import { DialogHost, Toast } from './ui.jsx'
import { stockState } from './lib.js'
import './App.css'

const TABS = [
  { id: 'sale', label: 'Sale', icon: 'cart' },
  { id: 'receipts', label: 'Receipts', icon: 'receipt' },
  { id: 'inventory', label: 'Inventory', icon: 'box' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
]

export default function App() {
  const [tab, setTab] = useState('sale')
  const [settings, setSettings] = useState(api.getSettings)
  const [items, setItems] = useState(api.cachedItems)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [pending, setPending] = useState(api.pendingSales().length)
  const [toast, setToast] = useState(null)

  const notify = useCallback((msg, kind = 'info') => setToast({ msg, kind, id: Date.now() }), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  const loadItems = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.getItems()
      setItems(r.items)
      setOffline(r.offline)
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [notify])

  const sync = useCallback(async () => {
    const sent = await api.syncOutbox()
    setPending(api.pendingSales().length)
    if (sent) {
      notify(`Synced ${sent} offline sale${sent > 1 ? 's' : ''}`, 'success')
      loadItems()
    }
  }, [loadItems, notify])

  useEffect(() => {
    loadItems().then(sync)
    const t = setInterval(sync, 30000)
    window.addEventListener('online', sync)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', sync)
    }
  }, [loadItems, sync])

  const onSettingsSaved = (s) => {
    api.saveSettings(s)
    setSettings(s)
    loadItems()
  }

  const statuses = [
    api.isDemo() && ['warn', 'Demo Mode'],
    offline && ['err', 'Offline'],
    pending > 0 && ['warn', `${pending} Unsynced`],
  ].filter(Boolean)
  const banner = statuses.length > 0 && (
    <div className="status-row">
      {statuses.map(([tone, label]) => (
        <span key={label} className={`status-pill ${tone}`}>
          <i />
          {label}
        </span>
      ))}
    </div>
  )

  const ctx = { items, setItems, settings, notify, reload: loadItems, loading, setPending, banner }
  const alerts = items.filter((i) => ['low', 'out'].includes(stockState(i))).length

  return (
    <div className="app">
      <main className="screen">
        {tab === 'sale' && <SaleScreen {...ctx} />}
        {tab === 'receipts' && <ReceiptsScreen {...ctx} />}
        {tab === 'inventory' && <InventoryScreen {...ctx} />}
        {tab === 'settings' && (
          <SettingsScreen {...ctx} onSave={onSettingsSaved} pending={pending} sync={sync} />
        )}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <span className="tab-icon">
              <Icon name={t.icon} size={26} strokeWidth={tab === t.id ? 2.1 : 1.7} />
              {t.id === 'inventory' && alerts > 0 && <span className="tab-badge">{alerts}</span>}
            </span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>

      <Toast key={toast?.id} toast={toast} />
      <DialogHost />
    </div>
  )
}
