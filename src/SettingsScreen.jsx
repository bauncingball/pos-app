import { useState } from 'react'
import * as api from './api.js'
import { Cell, Group, InputCell, Page } from './ui.jsx'
import { confirmDialog } from './lib.js'

const STEPS = [
  ['Create a project', 'Open script.google.com and start a new project.'],
  ['Add the code', 'Paste in apps-script/Code.gs from this project and save.'],
  ['Run setup', 'Choose “setup” in the toolbar, click Run, and allow access. This creates the POS Inventory and POS Sales spreadsheets.'],
  ['Copy the API key', 'It’s printed in the Execution log.'],
  ['Deploy', 'Deploy → New deployment → Web app. Execute as Me, access Anyone. Copy the URL.'],
  ['Connect', 'Paste the URL and key above, then tap Save & Connect.'],
]

export default function SettingsScreen({ settings, onSave, notify, pending, sync, reload, banner }) {
  const [form, setForm] = useState(settings)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const demo = !settings.url
  const dirty = JSON.stringify(form) !== JSON.stringify(settings)

  const save = async (next = form) => {
    next = { ...next, url: next.url.trim(), key: next.key.trim() }
    if (next.url && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(next.url)) {
      notify('URL should look like https://script.google.com/macros/s/…/exec', 'error')
      return
    }
    setBusy(true)
    const prev = api.getSettings()
    api.saveSettings(next)
    try {
      if (next.url) await api.ping()
      onSave(next)
      setForm(next)
      notify(next.url && next.url !== prev.url ? 'Connected to Google Sheets' : 'Settings saved', 'success')
    } catch (e) {
      api.saveSettings(prev)
      notify(`Couldn’t connect: ${e.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    const ok = await confirmDialog({
      title: 'Disconnect Google Sheets?',
      message: 'This device will switch to demo data. Nothing in your spreadsheets is deleted.',
      confirmLabel: 'Disconnect',
      destructive: true,
    })
    if (ok) save({ ...form, url: '', key: '' })
  }

  const resetDemo = async () => {
    const ok = await confirmDialog({
      title: 'Reset Demo Data?',
      message: 'All demo items and sales on this device will be replaced with the sample products.',
      confirmLabel: 'Reset',
      destructive: true,
    })
    if (!ok) return
    api.resetDemo()
    reload()
    notify('Demo data reset', 'success')
  }

  return (
    <Page title="Settings" banner={banner}>
      <Group header="Store" footer="Shown at the top of the Sale screen and on prices.">
        <InputCell label="Name">
          <input className="cell-input" value={form.storeName} onChange={set('storeName')} placeholder="My Store" />
        </InputCell>
        <InputCell label="Currency">
          <input className="cell-input" value={form.currency} onChange={set('currency')} maxLength={4} placeholder="₱" />
        </InputCell>
      </Group>

      <Group
        header="Google Sheets"
        footer={demo ? 'Without a connection, data is stored only on this device.' : 'Inventory and sales are saved to your Google Drive.'}
      >
        <Cell title="Status" detail={<span className={`status-dot ${demo ? 'warn' : 'ok'}`}>{demo ? 'Demo Mode' : 'Connected'}</span>} />
        <InputCell label="Web App URL" stacked>
          <input className="cell-input" value={form.url} onChange={set('url')} placeholder="https://script.google.com/macros/s/…/exec" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </InputCell>
        <InputCell label="API Key" stacked>
          <input className="cell-input" value={form.key} onChange={set('key')} placeholder="From the Apps Script log" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </InputCell>
      </Group>

      <Group>
        <Cell
          className="action"
          tone="blue"
          title={busy ? 'Connecting…' : form.url && form.url !== settings.url ? 'Save & Connect' : 'Save'}
          onClick={() => save()}
          disabled={busy || !dirty}
        />
        {!demo && <Cell className="action" tone="red" title="Disconnect" onClick={disconnect} disabled={busy} />}
      </Group>

      {pending > 0 && (
        <Group header="Offline Sales" footer="Sales made without a connection upload automatically when you’re back online.">
          <Cell title="Waiting to Upload" detail={pending} />
          <Cell className="action" tone="blue" title="Sync Now" onClick={sync} />
        </Group>
      )}

      {demo && (
        <Group footer="Replaces demo items and sales on this device with the sample products.">
          <Cell className="action" tone="red" title="Reset Demo Data" onClick={resetDemo} />
        </Group>
      )}

      <Group header="Connect Google Sheets">
        {STEPS.map(([title, body], i) => (
          <Cell key={title} icon={<span className="step-num">{i + 1}</span>} title={title} subtitle={body} className="step" />
        ))}
      </Group>
    </Page>
  )
}
