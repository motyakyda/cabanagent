import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

// Настройки живут в браузере и сразу применяются на всех экранах.
const KEY = 'caban.prefs', subs = new Set()
export const defaults = { pet: 'corgi', theme: 'night', name: '', nick: '', wishes: '', mail: '', notify: false, model: '', mode: 'Код', ask: 'risky', space: 0, hacker: true }
export const themes = [['night', 'Ночь'], ['forest', 'Лес'], ['deep', 'Глубина'], ['sunset', 'Закат'], ['paper', 'Бумага'], ['marsh', 'Зефир']]
export const pets = [['corgi', 'Корги'], ['boar', 'Кабан']]
let prefs = defaults
try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem(KEY)) } } catch {}
if (!themes.some(([id]) => id === prefs.theme)) prefs.theme = defaults.theme
if (!pets.some(([id]) => id === prefs.pet)) prefs.pet = defaults.pet

// Цвета темы для холстов. Источник один: переменные в app.css.
export const tone = {}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const blend = (a, b, k) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, k))))})` }
export const unit = (hex) => rgb(hex).map((v) => v / 255)
function paint() {
  document.documentElement.dataset.theme = prefs.theme
  const s = getComputedStyle(document.documentElement)
  for (const k of ['ink', 'fg', 'brand', 'add', 'del']) tone[k] = s.getPropertyValue(`--color-${k}`).trim()
  tone.light = ['paper', 'marsh'].includes(prefs.theme)
  tone.dim = blend(tone.ink, tone.fg, 0.27)
  document.querySelector('meta[name=theme-color]').content = tone.ink
}
paint()

export const getPrefs = () => prefs
export function setPrefs(next) {
  prefs = { ...prefs, ...next }
  try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch {}
  paint(); subs.forEach((f) => f())
}
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, getPrefs)

// Режим Aliberated живёт до перезагрузки. В нём зверь переодевается в хакера, если это не выключено в настройках.
let free = false, since = 0, here = null // here: режим открытого чата, он важнее общего
export const setHere = (v) => { if (v === here) return; if ((v ?? free) !== (here ?? free)) since = performance.now(); here = v; subs.forEach((f) => f()) }
export const setFree = (v) => { free = v; since = performance.now(); subs.forEach((f) => f()) }
export const useFree = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => here ?? free)
export const isHacker = () => (here ?? free) && prefs.hacker
export const useHacker = () => { usePrefs(); return useFree() && prefs.hacker }
// Насколько костюм уже надет: 0 только начал, 1 готово.
export const dressed = () => Math.min(1, (performance.now() - since) / 550)

// Новая тема расходится кругом от места нажатия.
export function setTheme(theme, x = innerWidth / 2, y = innerHeight / 2) {
  if (theme === prefs.theme) return
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return setPrefs({ theme })
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(() => flushSync(() => setPrefs({ theme }))).ready
    .then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(.4,0,.1,1)', pseudoElement: '::view-transition-new(root)' }))
    .catch(() => {})
}
