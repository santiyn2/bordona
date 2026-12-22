import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Tool({ label, className = '', children, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={'tool ' + className} title={label} aria-label={label} {...props}>{children}</button>
}

export function Popover({ label, button, children, align = 'right', className = '', active, above = false }: {
  label: string; button: ReactNode; children: (close: () => void) => ReactNode
  align?: 'left' | 'right' | 'center'; className?: string; active?: boolean; above?: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div ref={ref} className="popover-anchor">
    <Tool label={label} aria-expanded={open} aria-controls={open ? id : undefined}
      className={className + (active ? ' active' : '')} onClick={() => setOpen(!open)}>{button}</Tool>
    {open && <div id={id} role="group" aria-label={label} className={`popover ${align}${above ? ' above' : ''}`}>{children(() => setOpen(false))}</div>}
  </div>
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog aria-labelledby={id} ref={ref} onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="dialog-content">
      <header className="flex items-center justify-between gap-4">
        <h2 id={id}>{title}</h2>
        <Tool label="Cerrar" onClick={close}><X /></Tool>
      </header>
      {children}
    </div>
  </dialog>
}

export function NumberField({ value, min, max, onValue, label, optional, ...props }: {
  value?: number; min: number; max: number; onValue: (n: number) => void; label: string
  optional?: () => void; placeholder?: string; className?: string; step?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return <input type="number" aria-label={label} min={min} max={max} value={draft ?? value ?? ''}
    onChange={e => {
      setDraft(e.target.value)
      if (e.target.value === '' && optional) optional()
      else if (e.target.validity.valid && e.target.value) onValue(Number(e.target.value))
    }}
    onBlur={() => setDraft(null)}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
    {...props} />
}

export function Switch({ label, on, change }: { label: string; on: boolean; change: () => void }) {
  return <button type="button" role="switch" aria-checked={on} onClick={change} className="switch-row">
    <span>{label}</span><span className="switch-track"><span /></span>
  </button>
}
