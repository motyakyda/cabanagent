import { useEffect, useRef, useState } from 'react'
import { useMe } from './api'
import { accept, Agree } from './Rules'
import { blend, tone } from './prefs'

// Искры: квадратики того же шага, что и рисунок зверя. trail тянется хвостом влево от ползунка, иначе искры поднимаются от подписи.
export function Sparks({ trail, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const list = [], born = performance.now()
    let raf = 0, last = born, debt = 0
    const rnd = (a, b) => a + Math.random() * (b - a)
    const add = (w, h, burst) => {
      const a = trail ? rnd(-0.42, 0.42) + Math.PI : rnd(-2.3, -0.85), v = (trail ? rnd(26, 95) : rnd(22, 58)) * (burst ? 2.1 : 1)
      list.push({ x: trail ? w - 24 + rnd(-3, 3) : rnd(20, w - 20), y: trail ? h / 2 + rnd(-7, 7) : h - 46 + rnd(-3, 3), vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rnd(0.6, 1.7), s: Math.random() < 0.35 ? 3 : 2, wave: rnd(0, 6) })
    }
    const draw = (dt, t) => {
      const w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2)
      if (!w) return
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
      if (t - born < 90) for (let i = 0; i < 5; i++) add(w, h, true) // вспышка при включении
      for (debt += dt * (trail ? 60 : 44); debt > 1; debt--) add(w, h)
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.age += dt
        if (p.age > p.life) { list.splice(i, 1); continue }
        p.vx *= 1 - dt * 0.9; p.x += p.vx * dt; p.y += p.vy * dt + Math.sin(t / 160 + p.wave) * 0.18
        const k = p.age / p.life
        g.globalAlpha = Math.min(1, (1 - k) * 1.5) * (0.72 + Math.sin(t / 45 + p.wave) * 0.28)
        g.fillStyle = k < 0.3 ? blend(tone.light ? tone.del : tone.fg, tone.brand, k / 0.3) : blend(tone.brand, tone.del, (k - 0.3) / 0.6)
        g.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s)
      }
      g.globalAlpha = 1
    }
    if (still) { for (let i = 0; i < 24; i++) draw(0.04, born + 1000 + i * 40); return }
    const tick = (t) => { raf = requestAnimationFrame(tick); const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; draw(dt, t) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [trail])
  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none absolute ${className}`} />
}

// Строка под списком моделей.
export function Aliberated({ id, on, off, hot, onToggle, onHover }) {
  return (
    <div className="mt-1 border-t border-line pt-1">
      <div id={id} role="switch" aria-checked={on} aria-disabled={off} aria-label="Aliberated" onPointerMove={onHover} onClick={onToggle}
        className={`relative flex min-h-12 items-center gap-3 overflow-hidden px-3 py-2 ${off ? 'cursor-default text-faint' : `cursor-pointer ${hot ? 'bg-raise' : ''}`}`}>
        {on && <Sparks trail className="inset-0 h-full w-full" />}
        <span className="relative min-w-0 flex-1"><span className={on ? 'text-brand' : ''}>Aliberated</span><span className="block text-[12px] text-faint">{off ? 'Работает только с DeepSeek' : 'Для задач по кибербезопасности'}</span></span>
        <span className={`relative h-5 w-9 shrink-0 border transition-colors duration-300 ${on ? 'border-brand bg-brand/25' : 'border-faint'}`}>
          <i className={`absolute top-[3px] left-[3px] size-3 transition-[translate,background-color] duration-300 ease-[cubic-bezier(.16,1,.3,1)] ${on ? 'translate-x-4 bg-brand' : 'bg-faint'}`} />
        </span>
      </div>
    </div>
  )
}

// Щит с замочной скважиной: # контур, o заливка.
const shield = ['######.######', '#ooooo#ooooo#', '#ooooooooooo#', '#oooo...oooo#', '#oooo...oooo#', '#ooooo.ooooo#', '#ooooo.ooooo#', '.#oooo.oooo#.', '.#ooooooooo#.', '..#ooooooo#..', '...#ooooo#...', '....##o##....', '......#......']

// Предупреждение перед включением: отдельное окно, чтобы его нельзя было проскочить.
export function Warning({ onYes, onNo }) {
  const box = useRef(null), known = useMe()?.agreed.aliberated
  const [on, setOn] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { box.current.showModal() }, [])
  // Согласие с режимом спрашиваем один раз на каждую версию правил.
  const yes = async () => {
    if (known) return onYes()
    if (!on) return setErr('Сначала поставь галочку')
    setBusy(true)
    try { await accept('aliberated'); onYes() } catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <dialog ref={box} onCancel={(e) => { e.preventDefault(); onNo() }} onClick={(e) => e.target === box.current && onNo()} onKeyDown={(e) => e.stopPropagation()} aria-labelledby="free-title"
      className="animate-arrive m-auto w-[min(420px,calc(100vw-24px))] border border-line bg-panel p-0 text-fg backdrop:bg-ink/85">
      <div className="relative grid h-44 place-items-center overflow-hidden border-b border-line bg-ink" style={{ backgroundImage: 'radial-gradient(circle, var(--color-lamp) 22%, transparent 26%)', backgroundSize: '7px 7px' }}>
        <Sparks className="inset-0 h-full w-full" />
        <svg viewBox="0 0 13 13" shapeRendering="crispEdges" aria-hidden="true" className="relative size-[104px]">
          {shield.flatMap((row, y) => [...row].map((c, x) => c !== '.' && <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={c === '#' ? 'var(--color-brand)' : 'color-mix(in srgb, var(--color-brand) 28%, var(--color-ink))'} />))}
        </svg>
      </div>
      <div className="p-6">
        <h2 id="free-title" className="font-mono text-[1.45rem] leading-tight text-balance">Только для легальной кибербезопасности</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-soft">Проверяй свои системы или те, на которые есть разрешение владельца. За то, что сделано в этом режиме, отвечаешь ты.</p>
        {!known && <div className="mt-5"><Agree on={on} set={(v) => { setOn(v); setErr('') }} error={err} /></div>}
        <div className="mt-6 grid grid-cols-2 gap-2 text-[14px]">
          <button type="button" onClick={onNo} className="h-11 border border-line hover:bg-raise">Отмена</button>
          <button type="button" disabled={busy} onClick={yes} className={`h-11 bg-brand font-medium text-ink transition-colors hover:bg-fg ${known || on ? '' : 'opacity-50'}`}>Включить</button>
        </div>
      </div>
    </dialog>
  )
}
