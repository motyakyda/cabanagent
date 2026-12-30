import { useEffect, useRef, useState } from 'react'
import { blend, tone } from './prefs'

const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c)

// Полоса сжатия из тех же лампочек, что и рисунок зверя. now: { run, at, eta } или null; eta сервер уточняет на ходу.
export default function Compact({ now }) {
  const [shown, setShown] = useState(now), [left, setLeft] = useState(now?.eta ?? 0)
  const canvas = useRef(null), cur = useRef({ now, k: 0, ended: 0, eta: now?.eta, left: null })
  useEffect(() => {
    const c = cur.current
    if (now) { if (c.now?.run !== now.run) { c.k = 0; c.eta = now.eta; c.left = null } c.now = now; c.ended = 0; setShown(now); return }
    if (!c.now) return
    c.ended = performance.now() // дозажигаем до конца и убираем
    const id = setTimeout(() => { c.now = null; setShown(null) }, 900)
    return () => clearTimeout(id)
  }, [now])
  useEffect(() => {
    if (!shown) return
    const el = canvas.current, g = el.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = 0
    const draw = (ts) => {
      raf = requestAnimationFrame(draw)
      if (ts - last < (still ? 400 : 31)) return
      last = ts
      const c = cur.current, w = el.clientWidth, h = el.clientHeight, d = Math.min(devicePixelRatio || 1, 2), u = 5
      if (!w || !c.now) return
      if (el.width !== Math.round(w * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d) }
      const gone = (Date.now() - c.now.at) / 1000
      c.eta += (c.now.eta - c.eta) * 0.08 // новую оценку принимаем плавно
      const x = Math.min(0.985, gone / Math.max(c.eta, gone + 0.3)), rest = Math.max(0, Math.ceil(c.eta - gone))
      c.k = Math.max(c.k, c.k + ((c.ended ? 1 : x) - c.k) * (c.ended ? 0.25 : 0.12)) // назад полоса не ходит
      // Вверх число меняем, только если оценка выросла заметно, чтобы оно не дёргалось.
      if (c.left === null || rest < c.left || rest > c.left * 1.15 + 1) c.left = rest
      setLeft(c.ended ? 0 : c.left)
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
      const cols = Math.floor(w / u), rows = Math.floor(h / u), head = c.k * cols
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        // Край рваный: верхние и нижние лампочки чуть отстают, а строки сходятся к середине.
        const on = i < head - Math.abs(j - (rows - 1) / 2) * 1.6, wave = still ? 0 : Math.max(0, Math.sin(i * 0.22 - ts / 170 + Math.abs(j - (rows - 1) / 2) * 0.5)) ** 4
        const near = Math.max(0, 1 - (head - i) / 9)
        g.fillStyle = on ? blend(tone.brand, tone.fg, Math.min(1, wave * 0.65 + near * 0.5)) : tone.dim
        g.globalAlpha = on ? 1 : 0.45
        g.beginPath(); g.arc((i + 0.5) * u, (j + 0.5) * u, on ? 1.5 + wave * 0.6 + near * 0.3 : 0.9, 0, 6.3); g.fill()
      }
      g.globalAlpha = 1
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [!!shown])
  if (!shown) return null
  const time = !now ? 'готово' : left > 90 ? `осталось примерно ${Math.round(left / 60)} мин` : left > 0 ? `осталось примерно ${left} ${plural(left, 'секунда', 'секунды', 'секунд')}` : 'ещё чуть-чуть'
  return (
    <div role="status" aria-label="Сжимаю разговор" className={`animate-rise shrink-0 px-4 pb-3 transition-opacity duration-500 ${now ? '' : 'opacity-0 delay-300'}`}>
      <p className="mb-2 flex justify-between gap-4 text-[13px]"><span>{now ? 'Сжимаю разговор' : 'Разговор сжат'}</span><span aria-hidden="true" className="text-faint tabular-nums">{time}</span></p>
      <canvas ref={canvas} aria-hidden="true" className="block h-[25px] w-full" />
    </div>
  )
}
