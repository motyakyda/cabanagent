import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { blend, setPrefs, tone, usePrefs } from './prefs'
import { api, enter } from './api'
import { Agree, VERSION } from './Rules'
import { dots, mix, poses, scene } from './Worker'

// Что говорит хозяин двери в каждом состоянии; реплики сменяют друг друга.
const lines = (dog) => ({
  knock: ['Иду, иду!'],
  hello: [`Привет! Проходи, только ${dog ? 'лапы' : 'копыта'} вытри.`, dog ? 'Да, я корги. Кабан это имя.' : 'Я кабан. Самый настоящий.', 'Я тут код сторожу.', 'Кликни по двери, постучим ещё раз.'],
  name: ['Красивое имя. Мне бы такое.'],
  code: ['О, тайный пароль от двери!'],
  mail: ['Записываю. Спам не ем.'],
  pass: [`Не смотрю, ${dog ? 'лапы' : 'копыта'} на глазах.`],
  peek: ['Ну ты же сам показал. Одним глазком!'],
  error: ['Что-то не сходится. Глянь на поля.'],
  ok: ['Заходи!'],
})

const part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)))
const hop = (k) => (k <= 0 || k >= 1 ? 0 : -Math.sin(k * Math.PI) * 13)

function Talk({ state }) {
  const [i, setI] = useState(0), set = lines(usePrefs().pet === 'corgi')[state]
  useEffect(() => { setI(0); const id = setInterval(() => setI((n) => n + 1), 3400); return () => clearInterval(id) }, [state])
  return (
    <p className="min-h-[3.1rem] shrink-0 border-t border-line px-5 py-3 text-[15px] lg:px-8 lg:py-4">
      <span key={state + i} className="animate-rise block">{set[i % set.length]}</span>
    </p>
  )
}

function Stage({ live, onKnock }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), tiny = document.createElement('canvas'), q = tiny.getContext('2d', { willReadFrequently: true })
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, L = live.current
    let raf = 0, last = 0, prev = null, lx = 0, ly = 0
    const draw = (ts) => {
      const w = c.clientWidth, h = c.clientHeight
      if (!w || !h) return
      const d = Math.min(devicePixelRatio || 1, 2), u = Math.min(w / 100, h / 72), GW = Math.floor(w / u), GH = Math.floor(h / u)
      c.parentElement.style.setProperty('--s', `${u}px`)
      if (c.width !== Math.floor(w * d) || c.height !== Math.floor(h * d)) { c.width = Math.floor(w * d); c.height = Math.floor(h * d) }
      if (tiny.width !== GW || tiny.height !== GH) { tiny.width = GW; tiny.height = GH }
      const t = still ? 0.6 : ts / 1000, a = still ? 9 : (ts - L.born) / 1000, mid = GW / 2
      const floor = Math.round(Math.min(GH - 14, GH * 0.5 + 40)), at = (x, y = 0) => q.setTransform(1, 0, 0, 1, Math.round(x), Math.round(floor + y))
      if (a > 2.6 && L.state === 'knock') L.set('hello')
      const st = L.state, hide = st === 'pass' || st === 'peek', peek = st === 'peek', happy = st === 'ok', bad = st === 'error'
      lx += ((bad ? Math.sin(t * 16) * 1.3 : L.lx) - lx) * 0.25; ly += (L.ly - ly) * 0.2
      q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, GW, GH)

      // Табло
      const room = floor - 52
      if (room > 9) {
        const word = a < 1 ? 'Тук-тук' : a < 2.6 ? 'Это я!' : happy ? 'Заходи!' : bad ? 'Ой' : hide ? '••••••••'.slice(0, Math.max(1, Math.min(8, L.chars))) : L.name ? `Привет, ${L.name}`.slice(0, 18) : L.join ? 'Знакомимся?' : 'С возвращением'
        const size = Math.min(room * 0.8, 26, (GW * 0.92) / (word.length * 0.6))
        q.font = `600 ${size}px "Geist Mono Variable", monospace`; q.textAlign = 'center'; q.textBaseline = 'middle'
        q.fillStyle = bad ? tone.del : a < 2.6 || happy ? tone.brand : blend(tone.ink, tone.brand, 0.52); q.fillText(word, mid, room / 2 + 2)
      }

      // Дверь: пока закрыта, трясётся от стука; потом распахивается и льёт свет.
      const open = part(a, 1, 1.35), glow = 1 - part(a, 2.4, 3.6) * 0.72 + (happy ? 0.72 : 0), shake = a < 1 && Math.sin(a * 40) > 0.3 ? 1 : 0
      at(mid + shake)
      if (open) {
        q.fillStyle = blend(tone.ink, tone.brand, glow); q.fillRect(-17, -47, 34, 47)
        q.globalAlpha = 1; q.beginPath(); q.moveTo(-17, 1); q.lineTo(17, 1); q.lineTo(30, 7); q.lineTo(-30, 7); q.fill()
      }
      q.fillStyle = tone.dim; q.fillRect(-20, -50, 40, 3); q.fillRect(-20, -50, 3, 50); q.fillRect(17, -50, 3, 50)
      const leaf = 34 * (1 - open) || 0
      if (leaf > 1) { q.fillStyle = blend(tone.ink, tone.brand, 0.42); q.fillRect(-17, -47, leaf, 47); q.fillStyle = blend(tone.ink, tone.brand, 0.3); for (const y of [-42, -21]) q.fillRect(-13, y, Math.max(0, leaf - 8), 16); q.fillStyle = tone.brand; q.fillRect(-17 + leaf - 5, -23, 2.4, 2.4) }
      q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = tone.dim; for (let x = 0; x < GW; x += 3) if (Math.abs(x - mid) > 30) q.fillRect(x, floor, 1.2, 1.2)

      // Кабан выглядывает из-за двери и выпрыгивает к гостю.
      const up = part(a, 1.3, 1.75), out = part(a, 1.9, 2.5)
      if (up) {
        const aim = hide ? { ...poses.idle(t, { x: 0, y: 0, age: 9 }), l: [55.4, 15], r: peek ? [68, 24] : [64.6, 15], look: 0.6, ly: 0 }
          : happy ? poses.done(t) : poses.idle(t, { x: lx * 0.8, y: ly * 0.8, age: a - 2 })
        prev = prev && !still ? mix(prev, aim, 0.32) : aim
        q.save()
        if (out < 0.3) { at(mid); q.beginPath(); q.rect(-17, -47, 34, 47); q.clip() }
        q.setTransform(1, 0, 0, 1, Math.round(mid - 60), Math.round(floor - 49 + (1 - up) * 40 + hop(out) + (out >= 1 ? 3 : out * 3)))
        scene(q, 'idle', t, prev, false); q.restore()
      }
      if (happy) for (let i = 0; i < 40; i++) { const f = (t * (0.4 + (i % 5) * 0.07) + i * 0.37) % 1; q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = [tone.brand, tone.add, '#8fa6f2', tone.fg][i % 4]; q.fillRect((i * 47) % GW, f * floor, 1.8, 1.8) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); dots(g, q, GW, GH, u)
    }
    L.draw = () => still && draw(performance.now())
    const tick = (ts) => { raf = requestAnimationFrame(tick); if (ts - last > 31) { last = ts; draw(ts) } }
    if (!still) raf = requestAnimationFrame(tick)
    const move = (e) => { if (L.typing) return; const r = c.getBoundingClientRect(); L.lx = Math.max(-1.3, Math.min(1.3, ((e.clientX - r.left) / r.width - 0.5) * 3)); L.ly = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2)) }
    addEventListener('pointermove', move)
    const ro = new ResizeObserver(() => draw(performance.now())); ro.observe(c)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('pointermove', move) }
  }, [])
  return (
    <button type="button" onClick={onKnock} aria-label="Постучать в дверь ещё раз" className="relative block min-h-0 w-full flex-1 overflow-hidden"
      style={{ backgroundImage: 'radial-gradient(circle, var(--color-lamp) 22%, transparent 26%)', backgroundSize: 'var(--s,6px) var(--s,6px)' }}>
      <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />
    </button>
  )
}

function Field({ label, error, children, ...p }) {
  return (
    <label className="block">
      <span className="text-[14px] text-soft">{label}</span>
      <span className="relative mt-1.5 block">
        <input {...p} aria-invalid={!!error} className={`h-12 w-full border bg-panel px-4 text-[16px] transition-colors outline-none focus:border-brand ${children ? 'pr-12' : ''} ${error ? 'border-del' : 'border-line'}`} />{children}
      </span>
      {error && <span className="mt-1.5 block text-[13px] text-del">{error}</span>}
    </label>
  )
}

export default function Login({ join, code }) {
  const [state, setState] = useState('knock')
  const [v, setV] = useState({ name: '', mail: '', pass: '', code: code || '' })
  const [free, setFree] = useState(null)
  const [see, setSee] = useState(false), [agree, setAgree] = useState(false)
  const [err, setErr] = useState({})
  const live = useRef({ born: performance.now(), lx: 0, ly: 0, chars: 0 })
  const L = live.current
  L.state = state; L.set = setState; L.join = join; L.name = join ? v.name.trim().split(' ')[0] : ''; L.chars = v.pass.length
  useEffect(() => { L.draw?.() })
  useEffect(() => { setErr({}); setState((s) => (s === 'knock' ? s : 'hello')) }, [join])
  useEffect(() => () => clearTimeout(L.timer), [])

  // Он смотрит туда, где сейчас каретка.
  const follow = (id) => (e) => { L.typing = true; L.born = Math.min(L.born, performance.now() - 3500); L.lx = 0.55 + Math.min(0.75, e.target.value.length * 0.03); L.ly = { name: -0.2, mail: 0.1, pass: 0.4, code: 0.6 }[id]; setState(id === 'pass' && see ? 'peek' : id) }
  const leave = () => { L.typing = false; setState((s) => (s === 'ok' || s === 'error' ? s : 'hello')) }
  const bind = (id) => ({ name: id, value: v[id], onFocus: follow(id), onBlur: leave, onChange: (e) => { setV({ ...v, [id]: e.target.value }); setErr({ ...err, [id]: '', all: '' }); follow(id)(e) } })
  useEffect(() => { api('/hello').then((h) => setFree(h.first), () => setFree(false)) }, [])
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (state === 'ok' || busy) return
    const n = {}
    if (join && !v.name.trim()) n.name = 'Как тебя зовут?'
    if (!/^\S+@\S+\.\S+$/.test(v.mail)) n.mail = 'Нужен адрес вида name@mail.com'
    if (v.pass.length < 8) n.pass = 'Минимум 8 символов'
    if (join && !free && !v.code.trim()) n.code = 'Без него не пущу'
    if (join && !agree) n.agree = 'Без согласия с правилами аккаунт не создать'
    setErr(n); L.born = Math.min(L.born, performance.now() - 3500)
    if (Object.keys(n).length) { setState('error'); return }
    setBusy(true)
    let me
    try { me = await api(join ? '/join' : '/login', { mail: v.mail.trim(), password: v.pass, ...(join && { name: v.name.trim(), code: v.code.trim(), agree: VERSION }) }) } catch (x) { setErr({ all: x.message }); setState('error'); return } finally { setBusy(false) }
    document.activeElement?.blur(); setState('ok')
    if (join) setPrefs({ name: v.name.trim() })
    enter(me)
    // Кто пришёл по командной ссылке, после входа попадает в команду.
    let team = ''
    try { team = sessionStorage.getItem('caban.team') } catch { /* хранилище закрыто */ }
    const next = team ? `#/team/${team}` : '#/new'
    L.timer = setTimeout(() => { location.hash = next }, 1900)
  }
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:flex-row">
      <section className="flex h-[38dvh] min-h-[250px] flex-col lg:h-auto lg:min-w-0 lg:flex-1">
        <Stage live={live} onKnock={() => { L.born = performance.now(); setState('knock') }} />
        <Talk state={state} />
      </section>
      <main className="flex flex-col border-line px-5 py-6 lg:w-[460px] lg:overflow-y-auto lg:border-l lg:px-12 lg:py-8">
        <a href="#/" className="flex items-center gap-2 text-[14px] text-soft hover:text-fg"><ArrowLeft size={15} />На главную</a>
        <form onSubmit={submit} noValidate className="my-auto grid gap-5 py-8">
          <div>
            <h1 className="font-mono text-[2.1rem] leading-tight tracking-[-0.045em]">{join ? 'Будем знакомы' : 'С возвращением'}</h1>
            <p className="mt-2 text-[15px] text-soft">{join && free ? 'Ты первый, поэтому станешь хозяином. Код не нужен.' : join ? 'Уже есть аккаунт?' : free ? 'Здесь ещё никого нет.' : 'Нет аккаунта?'} {!(join && free) && <a href={`#/${join ? 'login' : 'join'}${code ? `/${code}` : ''}`} className="text-brand underline underline-offset-4 hover:text-fg">{join ? 'Войти' : 'Создать аккаунт'}</a>}</p>
          </div>
          {join && <Field label="Имя" autoComplete="given-name" error={err.name} {...bind('name')} />}
          <Field label="Почта" type="email" autoComplete="email" error={err.mail} {...bind('mail')} />
          <Field label="Пароль" type={see ? 'text' : 'password'} autoComplete={join ? 'new-password' : 'current-password'} error={err.pass} {...bind('pass')}>
            <button type="button" aria-label={see ? 'Скрыть пароль' : 'Показать пароль'} onMouseDown={(e) => e.preventDefault()} onClick={() => { setSee(!see); setState(see ? 'pass' : 'peek') }} className="absolute inset-y-0 right-0 grid w-12 place-items-center text-faint hover:text-fg">{see ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </Field>
          {join && free === false && <Field label="Код приглашения" autoComplete="off" spellCheck={false} error={err.code} {...bind('code')} />}
          {join && <Agree on={agree} set={(x) => { setAgree(x); setErr({ ...err, agree: '', all: '' }) }} error={err.agree} />}
          {err.all && <p role="alert" className="text-[14px] text-del">{err.all}</p>}
          <button className="group flex h-12 items-center justify-center gap-2 bg-brand font-medium text-ink transition-colors hover:bg-fg">{state === 'ok' ? 'Открываем' : busy ? 'Проверяем' : join ? 'Создать аккаунт' : 'Войти'}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></button>
        </form>
      </main>
    </div>
  )
}
