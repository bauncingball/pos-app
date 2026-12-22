import { useCallback, useEffect, useState } from 'react'
import * as api from './api.js'
import SaleScreen from './SaleScreen.jsx'
import ReceiptsScreen from './ReceiptsScreen.jsx'
import InventoryScreen from './InventoryScreen.jsx'
import SettingsScreen from './SettingsScreen.jsx'
import { stockState } from './ui.jsx'
import './App.css'

const TABS = [
  { id: 'sale', label: 'Sale', icon: '🛒' },
  { id: 'receipts', label: 'Receipts', icon: '🧾' },
  { id: 'inventory', label: 'Inventory', icon: '📦' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
]

export default function App() {
  const [tab, setTab] = useState('sale')
  const [settings, setSettings] = useState(api.getSettings)
  const [items, setItems] = useState(api.cachedItems)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [pending, setPending] = useState(api.pendingSales().length)
  const [toast, setToast] = useState(null)

  const notify = useCallback((msg, kind = 'info') => {
    setToast({ msg, kind, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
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
      notify(`Synced ${sent} offline sale${sent > 1 ? 's' : ''} to Google Sheets`, 'success')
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

  const ctx = { items, setItems, settings, notify, reload: loadItems, loading, setPending }
  const lowCount = items.filter((i) => ['low', 'out'].includes(stockState(i))).length

  return (
    <div className="app">
      <header className="topbar">
        <h1>{settings.storeName || 'POS'}</h1>
        <div className="badges">
          {api.isDemo() && <span className="badge warn">Demo data</span>}
          {offline && <span className="badge err">Offline</span>}
          {pending > 0 && <span className="badge warn">{pending} unsynced</span>}
        </div>
      </header>

      <main className="screen">
        {tab === 'sale' && <SaleScreen {...ctx} />}
        {tab === 'receipts' && <ReceiptsScreen {...ctx} />}
        {tab === 'inventory' && <InventoryScreen {...ctx} />}
        {tab === 'settings' && (
          <SettingsScreen settings={settings} onSave={onSettingsSaved} notify={notify} pending={pending} sync={sync} reload={loadItems} />
        )}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            {t.label}
            {t.id === 'inventory' && lowCount > 0 && <span className="dot">{lowCount}</span>}
          </button>
        ))}
      </nav>

      {toast && <div key={toast.id} className={`toast ${toast.kind}`}>{toast.msg}</div>}
    </div>
  )
}
