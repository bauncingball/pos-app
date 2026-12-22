import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { subscribeDialog } from './lib.js'

// Scroll view with a large title that hands off to a compact, translucent nav bar.
export function Page({ title, left, right, banner, children, className = '' }) {
  const [scrolled, setScrolled] = useState(false)
  return (
    <div className={`page ${className}`} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 30)}>
      <header className={`navbar ${scrolled ? 'scrolled' : ''}`}>
        <div className="nav-side">{left}</div>
        <div className="nav-title">{title}</div>
        <div className="nav-side right">{right}</div>
      </header>
      <h1 className="large-title">{title}</h1>
      {banner}
      <div className="page-content">{children}</div>
    </div>
  )
}

export function NavButton({ icon, label, onClick, disabled, bold, tone }) {
  return (
    <button
      type="button"
      className={`text-btn ${bold ? 'bold' : ''} ${tone ? `tone-${tone}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={icon ? label : undefined}
    >
      {icon ? <Icon name={icon} size={22} strokeWidth={2.1} /> : label}
    </button>
  )
}

// Modal sheet: slides up on phones, centered form sheet on wide screens.
export function Sheet({ title, onClose, left, right, footer, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" />
        <header className="sheet-head">
          <div className="nav-side">{left === undefined ? <NavButton label="Cancel" onClick={onClose} /> : left}</div>
          <h2 className="nav-title">{title}</h2>
          <div className="nav-side right">{right}</div>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Group({ header, footer, children, className = '' }) {
  return (
    <section className={`group ${className}`}>
      {header && <h3 className="group-header">{header}</h3>}
      <div className="group-body">{children}</div>
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  )
}

export function Cell({ icon, title, subtitle, detail, chevron, onClick, tone, children, className = '', disabled }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      className={`cell ${onClick ? 'tappable' : ''} ${tone ? `tone-${tone}` : ''} ${icon ? 'has-icon' : ''} ${className}`}
      onClick={onClick}
      {...(onClick ? { type: 'button', disabled } : {})}
    >
      {icon && <span className="cell-icon">{icon}</span>}
      {(title || subtitle) && (
        <span className="cell-text">
          {title && <span className="cell-title">{title}</span>}
          {subtitle && <span className="cell-sub">{subtitle}</span>}
        </span>
      )}
      {children}
      {detail != null && <span className="cell-detail">{detail}</span>}
      {chevron && <Icon name="chevronRight" size={15} strokeWidth={2.4} className="chevron" />}
    </Tag>
  )
}

// A row with a label on the left and an input filling the right.
export function InputCell({ label, stacked, children }) {
  return (
    <label className={`cell input-cell ${stacked ? 'stacked' : ''}`}>
      <span className="cell-label">{label}</span>
      {children}
    </label>
  )
}

export function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

export function Segmented({ options, value, onChange, className = '' }) {
  return (
    <div className={`segmented ${className}`} role="tablist">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function SearchField({ value, onChange, placeholder = 'Search' }) {
  return (
    <div className="search">
      <Icon name="search" size={17} strokeWidth={2.2} />
      <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="search-clear" aria-label="Clear search" onClick={() => onChange('')}>
          <Icon name="xmark" size={10} strokeWidth={3} />
        </button>
      )}
    </div>
  )
}

export function Stepper({ value, onChange }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(value - 1)} aria-label="Decrease">
        <Icon name="minus" size={16} strokeWidth={2.4} />
      </button>
      <span className="stepper-div" />
      <button type="button" onClick={() => onChange(value + 1)} aria-label="Increase">
        <Icon name="plus" size={16} strokeWidth={2.4} />
      </button>
    </div>
  )
}

export function Empty({ icon, title, children }) {
  return (
    <div className="empty">
      {icon && <Icon name={icon} size={44} strokeWidth={1.5} />}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

export function DialogHost() {
  const [d, setD] = useState(null)
  useEffect(() => subscribeDialog(setD), [])
  if (!d) return null
  const close = (v) => {
    d.resolve(v)
    setD(null)
  }
  return (
    <div className="alert-backdrop">
      <div className="alert" role="alertdialog" aria-modal="true" aria-label={d.title}>
        <div className="alert-text">
          <strong>{d.title}</strong>
          {d.message && <p>{d.message}</p>}
        </div>
        <div className="alert-actions">
          <button type="button" className={d.destructive ? 'bold' : ''} onClick={() => close(false)}>
            {d.cancelLabel || 'Cancel'}
          </button>
          <button type="button" className={d.destructive ? 'destructive' : 'bold'} onClick={() => close(true)}>
            {d.confirmLabel || 'OK'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Toast({ toast }) {
  if (!toast) return null
  const icon = { success: 'check', error: 'xmark', warn: 'tray' }[toast.kind]
  return (
    <div key={toast.id} className={`toast ${toast.kind}`} role="status">
      {icon && (
        <span className="toast-icon">
          <Icon name={icon} size={14} strokeWidth={3} />
        </span>
      )}
      {toast.msg}
    </div>
  )
}
