import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ChevronDown } from 'lucide-react'
import { dressed, getPrefs, isHacker, tone, useHacker } from './prefs'

// Свёрнут ли кабан: одно значение на все экраны, переживает перезагрузку.
const KEY = 'caban.folded', subs = new Set()
let folded = false
try { folded = localStorage.getItem(KEY) === '1' } catch {}
export const setFolded = (v) => { folded = v; try { localStorage.setItem(KEY, v ? '1' : '0') } catch {} subs.forEach((f) => f()) }
export const useFolded = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => folded)

// Кабан целиком. Рисуем его крошечным на скрытом холсте 120×59, потом каждый пиксель превращаем в точку.
const W = 120, H = 59, UP = 8, FLOOR = 48
const { sin, cos, abs, PI, floor } = Math
const coats = {
  corgi: { coat: '#cf8c52', deep: '#95603a', ear: '#e6a690', snout: '#f3ede4', paw: '#f3ede4' },
  boar: { coat: '#77777f', deep: '#46464d', head: '#8f8f98', snout: '#c9c9cf', paw: '#c9c9cf' },
}

// Поза на каждое действие: где тело, голова, лапы и ноги в момент t.
export const poses = {
  idle: (t, m = { x: 0, y: 0, age: 9 }) => ({ x: 60, y: sin(t * 2) * 0.4, hx: m.x * 2, hy: m.y * 1.5, tilt: m.x * 0.08, l: [49, 41], r: m.age < 2.6 ? [77 + sin(t * 11) * 4, 15] : [71, 41], look: m.x * 1.4, ly: m.y * 1.4 }),
  dash: (t) => poses.run(t * 1.6),
  read: (t) => ({ x: 60, y: 0, hx: sin(t * 2.2) * 0.8, hy: 2, l: [49, 37], r: [71, 37], look: sin(t * 2.2) * 1.2, ly: 0.8 }),
  find: (t) => { const x = 60 + sin(t * 0.9) * 32, d = cos(t * 0.9) >= 0 ? 1 : -1; return { x, y: -abs(sin(t * 7)) * 1.2, hx: d * 2.5, hy: 1.5, l: d > 0 ? [x - 14, 38] : [x - 17, 33], r: d > 0 ? [x + 17, 33] : [x + 14, 38], look: d, ly: 0.6, step: t * 7, d } },
  say: (t) => ({ x: 56, y: 0, hx: 1, hy: sin(t * 1.5) * 0.6, tilt: 0.12, l: [46, 40], r: [64, 28 + sin(t * 3) * 0.6], look: 1, ly: -0.8 }),
  edit: (t) => ({ x: 60, y: 0, hx: 0, hy: 2 + abs(sin(t * 9)) * 0.7, l: [53, 38 - (sin(t * 18) > 0 ? 3 : 0)], r: [67, 38 - (sin(t * 18) > 0 ? 0 : 3)], look: sin(t * 3) * 0.7, ly: 0.8 }),
  run: (t) => ({ x: 48, y: -abs(sin(t * 10)) * 3.5, hx: 2, hy: 0, tilt: 0.08, l: [38 + sin(t * 10) * 6, 33 - cos(t * 10) * 2], r: [58 - sin(t * 10) * 6, 33 + cos(t * 10) * 2], look: 1, ly: 0, step: t * 10, stride: 6 }),
  trip: (t) => ({ x: 52, y: 5, hx: 4, hy: 5 + sin(t * 5) * 0.5, tilt: 0.42, l: [40, 45], r: [68, 45], look: 0, ly: 0, dizzy: true }),
  done: (t) => { const j = abs(sin(t * 4.5)); return { x: 60, y: -j * 7, hx: 0, hy: 0, tilt: sin(t * 4.5) * 0.08, l: [44, 13 + j * 3], r: [76, 13 + j * 3], look: 0, ly: -0.4, happy: true } },
  stop: (t) => ({ x: 60, y: 1, hx: 0, hy: 4 + sin(t * 1.3) * 0.7, tilt: 0.1, l: [50, 42], r: [70, 42], look: 0, ly: 0, sleep: true }),
}

// Костюм хакера: толстовка с капюшоном, тёмные очки и бегущий код.
// Чёрная ткань на чёрном фоне не видна, поэтому у неё светлый кант.
const HOOD = '#2f2f35', FOLD = '#26262a', EDGE = '#6d6d78', GLOW = '#7dffb2'

export function scene(g, act, t, p, ground = true, pet = getPrefs().pet, hack = isHacker()) {
  const on = hack ? 1 - (1 - dressed()) ** 3 : 0
  const C = { ...coats[pet], white: '#fff', ink: '#17120e', eye: tone.brand, add: tone.add, del: tone.del, dim: tone.dim }
  const oval = (x, y, a, b, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill() }
  const line = (c, w, ...q) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() }
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h) }

  // Код сыплется по бокам, пока место не занято другими предметами.
  if (hack && ['idle', 'read', 'say'].includes(act)) for (let i = 0; i < 10; i++) {
    const right = i > 4
    if (right && act === 'say') continue
    const x = right ? 90 + (i - 5) * 6 : 6 + i * 6, head = (t * (15 + (i * 7) % 11) + i * 23) % 74 - 8
    for (let k = 0; k < 7; k++) { const y = floor((head - k * 3.4) / 3.4) * 3.4; if (y < -6 || y > 46 || (i * 5 + floor(y) * 3 + floor(t * 3)) % 5 === 0) continue; g.globalAlpha = on * (k ? 0.85 - k * 0.07 : 1); box(x, y, 2, 2, k ? (k < 3 ? '#4fae7c' : '#2c5946') : GLOW) }
    g.globalAlpha = 1
  }

  // Пол: во время тестов бежит навстречу.
  if (ground || act === 'run') for (let x = 0; x < W; x += 4) box(act === 'run' ? ((x - t * 45) % W + W) % W : x, FLOOR + 1, act === 'run' ? 2 : 1, 1, C.dim)
  if (act === 'find') for (let i = 0; i < 7; i++) { const x = 9 + i * 17, near = abs(x - (p.x + p.d * 17)) < 8; box(x - 3, 42 - (near ? 2 : 0), 6, 6, near ? C.eye : C.dim) }
  if (act === 'run') for (let i = 0; i < 3; i++) { const x = ((i * 42 - t * 45) % 126 + 126) % 126 - 3, past = x < 44; line(past ? C.add : C.dim, 1.6, [x, FLOOR], [x, 41], [x + 5, 41], [x + 5, FLOOR]) }

  // Ноги
  const s = p.step ?? 0, k = p.stride ?? 3
  for (const d of [-1, 1]) { const lift = p.step === undefined ? 0 : sin(s + (d > 0 ? PI : 0)); line(C.deep, 4.2, [p.x + d * 4, 43 + p.y], [p.x + d * 4.4 + lift * k, Math.min(FLOOR - 1.5, FLOOR - 1.5 + p.y * 0.8 - Math.max(0, cos(s + (d > 0 ? PI : 0))) * (p.step === undefined ? 0 : 3))]) }
  // Хвост и туловище
  if (pet === 'boar') {
    line(C.deep, 1.6, [p.x - 7, 38 + p.y], [p.x - 12, 35 + p.y + sin(t * 8)], [p.x - 11, 32 + p.y])
    oval(p.x, 34.5 + p.y, 8, 10, C.coat); oval(p.x, 36 + p.y, 4.8, 7, C.head)
  } else {
    // Пушистый хвост: виляет тем сильнее, чем веселее. Потом длинный корпус с белой манишкой.
    const wag = sin(t * (p.happy ? 18 : act === 'stop' ? 1 : 6)) * (p.happy ? 5 : act === 'stop' ? 0.4 : 2.4)
    line(C.deep, 5, [p.x - 6, 41 + p.y], [p.x - 13, 40 + p.y], [p.x - 17, 35 + p.y + wag]); line(C.snout, 3.4, [p.x - 17.4, 34 + p.y + wag], [p.x - 17.8, 32.4 + p.y + wag])
    oval(p.x, 34.5 + p.y, 8.6, 11, C.coat); oval(p.x, 33 + p.y, 5, 9, C.snout)
  }

  if (hack) {
    // Толстовка: корпус, карман и шнурки.
    g.globalAlpha = on
    oval(p.x, 34.5 + p.y, 10, 11.2, EDGE); oval(p.x, 34.5 + p.y, 8.8, 10, HOOD); line(EDGE, 1, [p.x - 5, 42 + p.y], [p.x - 4, 38 + p.y], [p.x + 4, 38 + p.y], [p.x + 5, 42 + p.y]); line(FOLD, 1.2, [p.x, 29 + p.y], [p.x, 37 + p.y])
    for (const d of [-1, 1]) line('#e8fff2', 1.1, [p.x + d * 2.4, 28 + p.y], [p.x + d * 2.7, 34 + p.y + sin(t * 3 + d) * 0.4])
    g.globalAlpha = 1
  }

  g.save(); g.translate(p.x + p.hx, 18 + p.y + p.hy); g.rotate(p.tilt ?? 0)
  if (hack) { g.globalAlpha = on; oval(0, 0.6, 14, 13.8, EDGE); oval(0, 0.8, 12.8, 12.6, HOOD); oval(0, 1.4, 11, 11, FOLD); g.globalAlpha = 1 }
  if (pet === 'boar') {
    // Морда кабана: уши, хохолок, янтарные глаза, пятачок и клыки.
    const ear = sin(t * 6) * 0.06 * (act === 'stop' ? 0 : 1)
    for (const d of [-1, 1]) { oval(d * 8.4, -9.2, 2.8, 5.4, C.coat, d * (0.55 + ear)); oval(d * 8.4, -9.2, 1.1, 3, '#2a2a2f', d * (0.55 + ear)) }
    for (const [x, h] of [[-3, 3], [0, 5], [3, 3]]) line(C.coat, 1.5, [x, -9], [x, -10 - h])
    oval(0, 0, 9.8, 10.5, C.head)
    for (const d of [-1, 1]) {
      const x = d * 4.4
      if (p.dizzy) { line(C.del, 1.2, [x - 1.6, -4.6], [x + 1.6, -1.4]); line(C.del, 1.2, [x + 1.6, -4.6], [x - 1.6, -1.4]) }
      else if (p.sleep || t % 4 > 3.87) box(x - 2, -2.6, 4, 1.2, C.ink)
      else if (p.happy) line('#ffe48c', 1.4, [x - 2, -2], [x, -4], [x + 2, -2])
      else { oval(x, -3, 2.7, 2.5, C.ink); oval(x + p.look * 0.7, -3 + p.ly * 0.6, 1.7, 1.7, '#ffd75e') }
    }
    oval(p.look * 0.6, 5, 5.8, 4.2, C.ink); oval(p.look * 0.6, 5, 5, 3.5, C.snout)
    for (const d of [-1, 1]) { box(d * 2 - 0.8 + p.look * 0.6, 3.6, 1.6, 2.8, C.ink); line(C.white, 1.7, [d * 6.7, 7.6], [d * 7.7, 4]) }
  } else {
    // Корги: большие стоячие уши, белая полоса и узкая мордочка.
    const ear = p.sleep || p.dizzy ? 0.75 : sin(t * 5) * 0.05
    for (const d of [-1, 1]) { oval(d * (7.6 + ear * 2), -9.5 + ear * 4, 3.9, 7.6, C.coat, d * (0.32 + ear)); oval(d * (7.7 + ear * 2), -8.8 + ear * 4, 2, 5.2, C.ear, d * (0.32 + ear)) }
    oval(0, -0.5, 10, 8.4, C.coat); oval(0, 4, 7.6, 5.4, C.coat)
    g.fillStyle = C.snout; g.beginPath(); g.moveTo(-1.1, -9); g.lineTo(1.1, -9); g.lineTo(2.6, 2); g.lineTo(-2.6, 2); g.fill()
    oval(p.look * 0.5, 5.4, 5.4, 4.6, C.snout)
    if (!p.dizzy) for (const d of [-1, 1]) oval(d * 4.8, -6.2 - (p.happy ? 0.6 : 0), 1.3, 0.8, '#f2cb9c')
    for (const d of [-1, 1]) {
      const x = d * 5
      if (p.dizzy) { line(C.del, 1.3, [x - 1.7, -3.6], [x + 1.7, -0.2]); line(C.del, 1.3, [x + 1.7, -3.6], [x - 1.7, -0.2]) }
      else if (p.sleep || t % 4 > 3.87) line(C.ink, 1.5, [x - 2, -1.4], [x, -0.8], [x + 2, -1.4])
      else if (p.happy) line(C.ink, 1.6, [x - 2, -0.8], [x, -2.8], [x + 2, -0.8])
      else { oval(x + p.look * 0.5, -1.8 + p.ly * 0.5, 2.6, 2.8, C.ink); oval(x + 0.7 + p.look, -2.8 + p.ly, 1.1, 1.1, C.white) }
    }
    // Улыбка до ушей и язык; грустит он, только когда упали тесты.
    const m = p.look * 0.6
    if (p.dizzy) line(C.deep, 1, [m - 2, 8], [m, 6.8], [m + 2, 8])
    else {
      if (!p.sleep) { oval(m, 7.6, 3, 2.2, '#5a2320'); oval(m + 0.3, 9.4 + sin(t * 9) * 0.5, 1.8, 2.7, '#f7808e'); box(m - 3.4, 4.6, 6.8, 1.9, C.snout) }
      line(C.deep, 1, [m - 3.9, 5.2], [m - 2.4, 7], [m, 6.2], [m + 2.4, 7], [m + 3.9, 5.2])
    }
    oval(p.look * 0.8, 3.2, 2.3, 1.7, C.ink)
  }
  if (hack) {
    // Край капюшона надо лбом, между ушами, и очки: падают сверху, по стёклам бежит блик.
    g.globalAlpha = on; g.strokeStyle = HOOD; g.lineWidth = 3; g.lineCap = 'butt'; g.beginPath(); g.ellipse(0, 1, 11.6, 11.4, 0, PI * 1.2, PI * 1.8); g.stroke(); g.globalAlpha = 1
    const y = (pet === 'boar' ? -5.6 : -4.4) - (1 - on) * 26 + (p.sleep ? 1.4 : 0), slip = p.dizzy ? 0.28 : 0
    g.save(); g.rotate(slip)
    box(-10.4, y, 20.8, 1.7, GLOW)
    for (const d of [-1, 1]) { const x = d * 5 - 4; box(x, y + 1.2, 8, 5, GLOW); box(x + 1.2, y + 1.7, 5.6, 3.3, '#0a120e'); const s = (t * 5 + d) % 9; if (s < 5) box(x + 1.2 + s * 0.9, y + 1.7, 1.2, 3.3, '#c9ffe0') }
    g.restore()
  }
  g.restore()

  // Предметы перед кабаном
  if (act === 'read') {
    const f = (t * 0.55) % 1, turn = f > 0.75 ? (f - 0.75) * 4 : 0
    box(49, 32, 10.5, 12, '#d9d9de'); box(60.5, 32, 10.5, 12, '#d9d9de')
    for (let i = 0; i < 4; i++) { const on = floor(t * 4) % 8; box(51, 34 + i * 2.5, 6, 1.1, on === i ? '#b88a00' : '#55555c'); box(62.5, 34 + i * 2.5, 6, 1.1, on === i + 4 ? '#b88a00' : '#55555c') }
    if (turn) box(60 + cos(turn * PI) * 10.5 - (turn > 0.5 ? 0 : 10.5 * cos(turn * PI)), 31, abs(cos(turn * PI)) * 10.5, 12, C.white)
  }
  if (act === 'edit') {
    // Из ноутбука вылетают строки кода.
    for (let i = 0; i < 6; i++) { const a = (t * 0.7 + i / 6) % 1, d = i % 2 ? 1 : -1, w = 7 + (i * 5) % 9; g.globalAlpha = 1 - a * a; box(60 + d * 26 - w / 2, 40 - a * 36, w, 1.8, i % 3 === 1 ? C.del : C.add); g.globalAlpha = 1 }
    box(47, 40, 26, 8, '#55555c'); box(58.5, 42.5, 3, 3, C.eye); box(43, 47.5, 34, 1.5, C.snout)
  }
  // Руки
  for (const [d, h] of [[-1, p.l], [1, p.r]]) { const arm = [[p.x + d * 7, 29.5 + p.y], [(p.x + d * 12 + h[0]) / 2, (32 + p.y + h[1]) / 2], h]; if (hack && on > 0.5) { line(EDGE, 5.4, ...arm); line(HOOD, 3.2, ...arm) } else line(C.deep, 3.5, ...arm); oval(h[0], h[1], 2.2, 2.2, C.paw) }
  if (act === 'find') { const h = p.d > 0 ? p.r : p.l; line(C.snout, 1.8, h, [h[0] + p.d * 3, h[1] - 4]); g.strokeStyle = C.eye; g.lineWidth = 1.8; g.beginPath(); g.arc(h[0] + p.d * 5, h[1] - 9, 5, 0, 7); g.stroke() }
  if (act === 'say') { for (let i = 0; i < 3; i++) oval(86 + i * 7, 13, 1.7, 1.7 + Math.max(0, sin(t * 5 - i)) * 0.9, sin(t * 5 - i) > 0 ? C.eye : C.dim); oval(75, 19, 1.3, 1.3, C.dim); g.strokeStyle = C.dim; g.lineWidth = 1.3; g.beginPath(); g.ellipse(93, 13, 15, 8, 0, 0, 7); g.stroke() }
  if (act === 'trip') for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; oval(p.x + 6 + cos(a) * 15, 10 + sin(a) * 3, 1.5, 1.5, C.del) }
  if (act === 'done') for (let i = 0; i < 26; i++) { const a = (t * (0.35 + (i % 5) * 0.06) + i * 0.37) % 1; box((i * 47) % W + sin(t * 3 + i) * 2, a * 48, 1.7, 1.7, [C.eye, C.add, C.white][i % 3]) }
  if (act === 'stop') for (let i = 0; i < 3; i++) { const a = (t * 0.3 + i / 3) % 1, x = 76 + a * 14, y = 14 - a * 12, z = 1.5 + a * 2; g.globalAlpha = 1 - a; line(C.snout, 1.1, [x, y], [x + z, y], [x, y + z], [x + z, y + z]); g.globalAlpha = 1 }
}

// Каждый непрозрачный пиксель скрытого холста становится светящейся точкой. На светлой теме это капля краски.
export function dots(g, q, w, h, u, ox = 0, oy = 0) {
  const px = q.getImageData(0, 0, w, h).data, day = tone.light, k = day ? 0.84 : 1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, al = px[i + 3]
    if (al < 118) continue
    const lum = Math.max(px[i], px[i + 1], px[i + 2]) / 255
    if (!day && lum < 0.14) continue
    g.fillStyle = `rgb(${px[i] * k | 0},${px[i + 1] * k | 0},${px[i + 2] * k | 0})`
    g.beginPath(); g.arc(ox + (x + 0.5) * u, oy + (y + 0.5) * u, u * (day ? 0.45 : 0.27 + 0.2 * lum) * (al / 255), 0, 6.3); g.fill()
  }
}

export const mix = (a, b, k) => {
  const o = { ...b }
  for (const q of ['x', 'y', 'hx', 'hy', 'look', 'ly']) o[q] = a[q] + (b[q] - a[q]) * k
  o.tilt = (a.tilt ?? 0) + ((b.tilt ?? 0) - (a.tilt ?? 0)) * k
  o.l = a.l.map((v, i) => v + (b.l[i] - v) * k); o.r = a.r.map((v, i) => v + (b.r[i] - v) * k)
  return o
}

export function actOf(pb, session) {
  const s = session.steps[pb.i]
  if (pb.done) return { act: 'done', text: 'Готово, можно принимать' }
  if (pb.waiting) return { act: 'say', text: 'Ждёт твоего «да»' }
  if (!pb.running) return { act: 'stop', text: 'Отдыхает' }
  const f = s.t === 'edit' && session.files[s.file].path
  return { act: s.t, bad: s.bad, ms: s.ms, text: { read: `Читает ${s.label}`, find: `Ищет ${s.label}`, say: 'Обдумывает', edit: `Правит ${f}`, run: 'Прогоняет тесты' }[s.t] }
}

export default function Worker({ act, bad, ms, text, bare, pet, className = '' }) {
  const small = useFolded(), hacker = useHacker()
  const ref = useRef(null), now = useRef({})
  // Время начала действия нужно, чтобы падение случилось к концу прогона.
  if (now.current.act !== act) now.current = { act, bad, ms, at: performance.now() }
  now.current.pet = pet
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), tiny = document.createElement('canvas')
    tiny.width = W; tiny.height = H
    const q = tiny.getContext('2d', { willReadFrequently: true }), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = 0, prev = null
    const eyes = { x: 0, y: 0 }
    const draw = (ts) => {
      const w = c.clientWidth, h = c.clientHeight
      if (!w || !h) return
      const n = now.current, age = ts - n.at, t = still ? 0.6 : ts / 1000
      const a = n.act === 'run' && n.bad && age > n.ms * 0.55 ? 'trip' : n.act
      const aim = poses[a](t, a === 'idle' ? { ...eyes, age: 9 } : undefined)
      prev = prev && !still ? mix(prev, aim, a === 'run' || a === 'done' || a === 'edit' ? 0.55 : 0.3) : aim
      q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, W, H); q.translate(0, UP)
      scene(q, a, t, prev, true, n.pet)
      const d = Math.min(devicePixelRatio || 1, 2)
      if (c.width !== floor(w * d) || c.height !== floor(h * d)) { c.width = floor(w * d); c.height = floor(h * d) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
      const u = Math.min(w / W, h / H, 5.2)
      dots(g, q, W, H, u, (w - W * u) / 2, h - H * u)
    }
    // 30 кадров в секунду достаточно для точечной анимации и бережёт процессор.
    const tick = (ts) => { raf = requestAnimationFrame(tick); if (ts - last > 31) { last = ts; draw(ts) } }
    const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting && !still) raf = requestAnimationFrame(tick) })
    io.observe(c)
    const move = (e) => { const r = c.getBoundingClientRect(); eyes.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 260)); eyes.y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / 260)) }
    if (bare) addEventListener('pointermove', move)
    const ro = new ResizeObserver(() => draw(performance.now())); ro.observe(c)
    c.redraw = () => still && draw(performance.now())
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); removeEventListener('pointermove', move) }
  }, [])
  useEffect(() => { ref.current.redraw() }, [act, pet, hacker])
  return (
    <div className={`flex min-h-0 flex-col overflow-hidden ${className}`}>
      <canvas ref={ref} role="img" aria-label={`Кабан: ${text}`} className={`min-h-0 w-full flex-1 transition-opacity duration-300 ${small && !bare ? 'opacity-0' : ''}`} />
      {!bare && <button onClick={() => setFolded(!small)} aria-expanded={!small} title={small ? 'Развернуть кабана' : 'Свернуть кабана'}
        className="group flex h-11 shrink-0 items-center gap-3 px-4 text-left text-[13px] text-soft transition-colors hover:bg-raise hover:text-fg">
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <span className="shrink-0 text-faint group-hover:text-fg max-sm:sr-only">{small ? 'Развернуть' : 'Свернуть'}</span>
        <ChevronDown size={16} className={`shrink-0 transition-transform duration-300 ${small ? 'rotate-180' : ''}`} />
      </button>}
    </div>
  )
}
