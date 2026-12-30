// Объёмные морды корги и кабана: поверхность задана формулой расстояния, точки притягиваются к ней.
const { hypot, abs, min, max, random } = Math
const ell = (x, y, z, a, b, c) => { const k = hypot(x / a, y / b, z / c), q = hypot(x / a / a, y / b / b, z / c / c); return q ? (k * (k - 1)) / q : -min(a, b, c) }
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
const cone = (x, y, z, a, b, r1, r2) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]
  const t = max(0, min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)))
  return hypot(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t)
}
const turn = (x, y, ox, oy, a) => { const c = Math.cos(a), s = Math.sin(a), u = x - ox, v = y - oy; return [u * c - v * s, u * s + v * c] }

// Корги: круглая голова, большие уши, короткая мордочка, нос и высунутый язык.
function corgi(px, y, z) {
  const x = abs(px)
  let d = smin(ell(x, y - 0.1, z, 0.55, 0.47, 0.5), ell(x, y + 0.12, z - 0.14, 0.48, 0.33, 0.42), 0.18)
  d = smin(d, cone(x, y, z, [0, -0.12, 0.32], [0, -0.17, 0.82], 0.28, 0.16), 0.16)
  d = max(d, -ell(x - 0.23, y - 0.11, z - 0.5, 0.115, 0.115, 0.08))
  const [u, v] = turn(x, y, 0.4, 0.74, 0.26), w = 0.215 - max(0, v) * 0.16
  return smin(d, max(ell(u, v, z + 0.04, w, 0.47, 0.1), -ell(u, v + 0.02, z - 0.05, w * 0.68, 0.36, 0.09)), 0.07)
}
const nose = (px, y, z) => ell(px, y + 0.09, z - 0.95, 0.105, 0.07, 0.065)
const tongue = (px, y, z) => ell(px, y + 0.39, z - 0.87, 0.085, 0.15, 0.04)

// Кабан: пятачок, клыки, хохолок.
const mane = [[0.12, 0.59, 0.24, 0], [0.04, 0.58, 0.2, 0.1], [-0.04, 0.55, 0.14, 0.2]]
function boar(px, y, z) {
  const x = abs(px)
  let d = smin(ell(x, y - 0.02, z, 0.6, 0.6, 0.62), ell(x, y + 0.24, z - 0.18, 0.5, 0.38, 0.5), 0.2)
  d = smin(d, max(cone(x, y, z, [0, -0.17, 0.3], [0, -0.22, 1.05], 0.36, 0.27), z - 0.98), 0.14)
  d = max(d, -ell(x - 0.115, y + 0.2, z - 1.0, 0.06, 0.095, 0.16))
  d = max(d, -ell(x - 0.27, y - 0.16, z - 0.58, 0.13, 0.12, 0.1))
  const [u, v] = turn(x, y, 0.56, 0.62, 0.6)
  d = smin(d, max(ell(u, v, z + 0.05, 0.18, 0.36, 0.1), -ell(u, v, z - 0.04, 0.12, 0.28, 0.09)), 0.05)
  for (const [mz, my, h, mx] of mane) d = smin(d, cone(x, y, z, [mx, my - 0.05, mz], [mx * 1.35, my + h, mz - 0.04], 0.07, 0.006), 0.04)
  return d
}
const T = [[0.27, -0.43, 0.6], [0.38, -0.43, 0.72], [0.46, -0.29, 0.78], [0.46, -0.07, 0.78]]
const tusk = (px, y, z) => { const x = abs(px); return min(cone(x, y, z, T[0], T[1], 0.066, 0.064), cone(x, y, z, T[1], T[2], 0.064, 0.047), cone(x, y, z, T[2], T[3], 0.047, 0.006)) }
const eye = (ex, ey, ez, r) => (px, y, z) => hypot(abs(px) - ex, y - ey, z - ez) - r

// [форма, доля точек, метка, нижняя граница, верхняя граница]; slim сужает готовую морду.
const shapes = {
  corgi: { slim: 1, parts: [[eye(0.23, 0.11, 0.44, 0.1), 0.06, 2, [0.35, 0, 0.36], [0, 0.23, 0.56]], [nose, 0.035, 1, [0.13, -0.18, 0.87], [0, 0, 1.04]], [tongue, 0.045, 3, [0.11, -0.56, 0.82], [0, -0.23, 0.92]], [corgi, 1, 0, [0.85, -0.6, -0.65], [0, 1.28, 1.05]]] },
  boar: { slim: 0.84, parts: [[eye(0.27, 0.16, 0.53, 0.108), 0.06, 2, [0.39, 0.04, 0.46], [0, 0.28, 0.66]], [tusk, 0.07, 1, [0.54, -0.5, 0.56], [0, -0.05, 0.86]], [boar, 1, 0, [1, -0.75, -0.7], [0, 1, 1.1]]] },
}

export function samplePet(pet, n) {
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), tag = new Float32Array(n)
  const { parts, slim } = shapes[pet]
  let i = 0
  for (const [f, share, id, lo, hi] of parts) {
    const end = share === 1 ? n : Math.floor(i + n * share), e = 0.002
    for (let guard = 0; i < end && guard < n * 12; guard++) {
      let x = (random() * 2 - 1) * lo[0], y = lo[1] + random() * (hi[1] - lo[1]), z = lo[2] + random() * (hi[2] - lo[2]), d = 1, a = 0, b = 0, c = 0
      if (id === 0 && abs(f(x, y, z)) > 0.16) continue
      for (let k = 0; k < 5; k++) {
        d = f(x, y, z); a = f(x + e, y, z) - d; b = f(x, y + e, z) - d; c = f(x, y, z + e) - d
        const l = hypot(a, b, c) || 1; a /= l; b /= l; c /= l
        if (k < 4) { x -= a * d; y -= b * d; z -= c * d }
      }
      if (abs(d) > 0.012 || !(x === x)) continue
      P.set([x, y, z], i * 3); N.set([a, b, c], i * 3); tag[i++] = id
    }
  }
  for (let k = 0; k < n; k++) { P[k * 3] *= slim; const a = N[k * 3] / slim, l = hypot(a, N[k * 3 + 1], N[k * 3 + 2]) || 1; N[k * 3] = a / l; N[k * 3 + 1] /= l; N[k * 3 + 2] /= l }
  // Порядок от редкого к плотному: любое начало облака покрывает морду ровно, без комков.
  const order = [], used = new Uint8Array(n)
  for (const r of [0.034, 0.024, 0.018, 0.014, 0.01]) {
    const grid = new Map(), key = (a, b, c) => (a + 200) * 160000 + (b + 200) * 400 + c + 200
    const put = (k) => { const q = key(Math.floor(P[k * 3] / r), Math.floor(P[k * 3 + 1] / r), Math.floor(P[k * 3 + 2] / r)); const l = grid.get(q); l ? l.push(k) : grid.set(q, [k]) }
    order.forEach(put)
    for (let k = 0; k < n; k++) {
      if (used[k]) continue
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], a = Math.floor(x / r), b = Math.floor(y / r), c = Math.floor(z / r), lim = (tag[k] ? r * 0.62 : r) ** 2
      let ok = true
      for (let u = -1; ok && u < 2; u++) for (let v = -1; ok && v < 2; v++) for (let w = -1; ok && w < 2; w++)
        for (const m of grid.get(key(a + u, b + v, c + w)) || []) if ((P[m * 3] - x) ** 2 + (P[m * 3 + 1] - y) ** 2 + (P[m * 3 + 2] - z) ** 2 < lim) { ok = false; break }
      if (ok) { used[k] = 1; order.push(k); put(k) }
    }
  }
  for (let k = 0; k < n; k++) if (!used[k]) order.push(k)
  const pick = (a, w) => { const o = new Float32Array(a.length); order.forEach((k, i) => { for (let m = 0; m < w; m++) o[i * w + m] = a[k * w + m] }); return o }
  return { P: pick(P, 3), N: pick(N, 3), tag: pick(tag, 1) }
}

// Готовое облако из public/<зверь>.bin; первые n точек уже распределены ровно.
export async function loadPet(pet, n) {
  const r = await fetch(`/${pet}.bin`)
  if (!r.ok) throw new Error(`${pet}.bin ${r.status}`)
  const buf = await r.arrayBuffer(), all = buf.byteLength / 10
  return {
    P: Float32Array.from(new Int16Array(buf, 0, n * 3), (v) => v / 16000),
    N: Float32Array.from(new Int8Array(buf, all * 6, n * 3), (v) => v / 127),
    tag: Float32Array.from(new Uint8Array(buf, all * 9, n)),
  }
}

// Превращает строки текста в облако точек с цветами.
export function sampleText(n, lines, size = 90) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })
  const font = `500 ${size}px "Geist Mono Variable", monospace`
  g.font = font
  const w = Math.ceil(max(...lines.map(([t]) => g.measureText(t).width))), lh = size * 1.5
  c.width = w; c.height = Math.ceil(lh * lines.length)
  g.font = font; g.textBaseline = 'middle'
  lines.forEach(([t, color], i) => { g.fillStyle = color; g.fillText(t, 0, lh * (i + 0.5)) })
  const px = g.getImageData(0, 0, c.width, c.height).data, hit = []
  for (let k = 3; k < px.length; k += 4) if (px[k] > 130) hit.push((k - 3) / 4)
  const P = new Float32Array(n * 2), K = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const h = hit[Math.floor(random() * hit.length)]
    P[i * 2] = ((h % w) + random()) / w - 0.5; P[i * 2 + 1] = (c.height / 2 - Math.floor(h / w) - random()) / w
    for (let j = 0; j < 3; j++) K[i * 3 + j] = px[h * 4 + j] / 255
  }
  return { P, K }
}
