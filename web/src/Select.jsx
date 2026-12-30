import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import Brand from './Brand'
import { Aliberated, Warning } from './Aliberated'

// Свой выпадающий список. Фокус остаётся на кнопке, список живёт в body, чтобы его ничто не обрезало.
// free добавляет под список переключатель Aliberated: { on, set, off }.
export default function Select({ label, value, options, onChange, icon, free, className = '' }) {
  const items = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  const chosen = Math.max(0, items.findIndex((o) => o.value === value))
  const [at, setAt] = useState(null)
  const [hot, setHot] = useState(chosen)
  const btn = useRef(null), list = useRef(null), id = useId()
  const [asking, setAsking] = useState(false)
  const open = !!at, close = () => setAt(null)
  const last = items.length + (free && !free.off ? 1 : 0)
  const flip = () => { if (free.off) return; if (free.on) free.set(false); else { close(); setAsking(true) } }
  const agree = () => { setAsking(false); free.set(true) }

  const show = () => {
    setHot(chosen)
    if (innerWidth < 768) return setAt({ sheet: true })
    const r = btn.current.getBoundingClientRect(), want = Math.min(items.length * 40 + 10, 260) + (free ? 58 : 0)
    const up = innerHeight - r.bottom < want + 12 && r.top > innerHeight - r.bottom
    const width = Math.min(Math.max(r.width, free ? 290 : 220), innerWidth - 16)
    setAt({ width, left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), maxHeight: (up ? r.top : innerHeight - r.bottom) - 12, ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }), transformOrigin: up ? 'bottom' : 'top' })
  }
  const pick = (i) => { if (i === items.length) return flip(); if (items[i].disabled) return; close(); if (items[i].value !== value) onChange(items[i].value) }
  const step = (from, d) => { let i = from; do i = (i + d + last) % last; while (items[i]?.disabled); setHot(i) }
  const key = (e) => {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() } return }
    if (e.key === 'Tab') return close()
    const act = { ArrowDown: () => step(hot, 1), ArrowUp: () => step(hot, -1), Home: () => step(-1, 1), End: () => step(0, -1), Enter: () => pick(hot), ' ': () => pick(hot), Escape: close }[e.key]
    if (act) { e.preventDefault(); e.stopPropagation(); act() }
  }

  // Прокрутка или изменение окна уводят кнопку из-под списка, поэтому закрываем.
  useEffect(() => {
    if (!open || at.sheet) return
    const away = (e) => { if (!list.current?.contains(e.target)) close() }
    addEventListener('scroll', away, true); addEventListener('resize', close)
    return () => { removeEventListener('scroll', away, true); removeEventListener('resize', close) }
  }, [open])
  useLayoutEffect(() => { list.current?.querySelector('ul').children[hot]?.scrollIntoView({ block: 'nearest' }) }, [open, hot])

  return (
    <>
      <button ref={btn} type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={id} aria-activedescendant={open ? `${id}-${hot}` : undefined}
        onClick={() => { btn.current.focus(); open ? close() : show() }} onKeyDown={key} onBlur={close}
        className={`flex min-w-0 items-center gap-2 text-left transition-colors ${className}`}>
        {icon}{items[chosen].brand && <Brand name={items[chosen].brand} size={15} />}<span className="min-w-0 flex-1 truncate">{items[chosen].label}</span>
        <ChevronDown size={14} className={`shrink-0 text-faint transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && createPortal(<>
        {at.sheet && <div aria-hidden="true" onPointerDown={(e) => e.preventDefault()} onClick={close} className="fixed inset-0 z-50 bg-ink/75" />}
        <div ref={list} style={at.sheet ? undefined : at} onPointerDown={(e) => e.preventDefault()}
          className={`fixed z-50 overflow-y-auto bg-panel font-sans text-fg ${at.sheet ? 'inset-x-0 bottom-0 max-h-[75dvh] animate-sheet overscroll-contain border-t border-line px-2 pt-4 pb-[max(12px,env(safe-area-inset-bottom))] text-[16px]' : 'animate-pop border border-line p-1 text-[14px] shadow-[0_18px_40px_-12px_rgb(0_0_0/.55)]'}`}>
          {at.sheet && <p className="px-3 pb-2 text-[14px] text-faint">{label}</p>}
          <ul id={id} role="listbox" aria-label={label}>
          {items.map((o, i) => <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} aria-disabled={o.disabled} onPointerMove={() => !o.disabled && setHot(i)} onClick={() => pick(i)}
            className={`flex ${at.sheet ? 'min-h-13' : 'min-h-10'} cursor-pointer items-center gap-3 px-3 py-2 ${o.disabled ? 'cursor-default text-faint' : i === hot ? 'bg-raise' : ''}`}>
            {o.brand && <Brand name={o.brand} size={18} />}
            <span className="min-w-0 flex-1">{o.label}{o.note && <span className="block text-[12px]">{o.note}</span>}</span>
            {i === chosen && <Check size={15} className="shrink-0 text-brand" />}
          </li>)}
          </ul>
          {free && <Aliberated id={`${id}-${items.length}`} {...free} hot={hot === items.length} onHover={() => !free.off && setHot(items.length)} onToggle={flip} />}
        </div></>, document.body)}
      {asking && createPortal(<Warning onYes={agree} onNo={() => setAsking(false)} />, document.body)}
    </>
  )
}
