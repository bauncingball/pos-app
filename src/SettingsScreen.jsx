import { useState } from 'react'
import * as api from './api.js'
import { Field } from './ui.jsx'

export default function SettingsScreen({ settings, onSave, notify, pending, sync, reload }) {
  const [form, setForm] = useState(settings)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const demo = !settings.url

  const save = async () => {
    const next = { ...form, url: form.url.trim(), key: form.key.trim() }
    if (next.url && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(next.url)) {
      notify('The URL should look like https://script.google.com/macros/s/…/exec', 'error')
      return
    }
    setBusy(true)
    const prev = api.getSettings()
    api.saveSettings(next)
    try {
      if (next.url) await api.ping()
      onSave(next)
      notify(next.url ? 'Connected to Google Sheets' : 'Settings saved', 'success')
    } catch (e) {
      api.saveSettings(prev)
      notify(`Could not connect: ${e.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page settings">
      <section className="card">
        <h3>Store</h3>
        <Field label="Store name"><input value={form.storeName} onChange={set('storeName')} /></Field>
        <Field label="Currency symbol"><input value={form.currency} onChange={set('currency')} maxLength={4} /></Field>
      </section>

      <section className="card">
        <h3>Google Sheets connection</h3>
        <p className="status-line">
          Status: <strong>{demo ? 'Demo mode (data saved on this device only)' : 'Connected to Google Sheets'}</strong>
        </p>
        <Field label="Web app URL" hint="From Apps Script: Deploy → Manage deployments">
          <input value={form.url} onChange={set('url')} placeholder="https://script.google.com/macros/s/…/exec" autoCapitalize="off" autoCorrect="off" />
        </Field>
        <Field label="API key" hint="Shown in the Apps Script log after running setup()">
          <input value={form.key} onChange={set('key')} autoCapitalize="off" autoCorrect="off" />
        </Field>
        <button className="primary big" disabled={busy} onClick={save}>
          {busy ? 'Testing connection…' : 'Save'}
        </button>
        {!demo && (
          <button className="link" onClick={() => setForm({ ...form, url: '', key: '' })}>
            Disconnect (clear URL and key, then Save)
          </button>
        )}
      </section>

      {pending > 0 && (
        <section className="card">
          <h3>Offline sales</h3>
          <p>{pending} sale{pending > 1 ? 's' : ''} saved on this device are waiting to upload.</p>
          <button className="primary" onClick={sync}>Sync now</button>
        </section>
      )}

      {demo && (
        <section className="card">
          <h3>Demo data</h3>
          <p>Start over with the sample products and no sales.</p>
          <button
            className="danger-btn"
            onClick={() => {
              if (!confirm('Erase all demo items and sales on this device?')) return
              api.resetDemo()
              reload()
              notify('Demo data reset', 'success')
            }}
          >
            Reset demo data
          </button>
        </section>
      )}

      <section className="card">
        <h3>How to connect Google Sheets</h3>
        <ol className="steps">
          <li>Open <b>script.google.com</b> and create a new project.</li>
          <li>Paste in the contents of <code>apps-script/Code.gs</code> from this project and save.</li>
          <li>Pick <b>setup</b> in the function menu, click <b>Run</b>, then approve access. This creates the <b>POS Inventory</b> and <b>POS Sales</b> spreadsheets in your Drive.</li>
          <li>Open <b>View → Logs</b> (or the Execution log) and copy the API key.</li>
          <li><b>Deploy → New deployment → Web app</b>. Set Execute as <b>Me</b> and Who has access to <b>Anyone</b>. Copy the URL.</li>
          <li>Paste the URL and key above and tap Save.</li>
        </ol>
      </section>
    </div>
  )
}
