import { useEffect, useRef, useState } from 'react'
import { GitBranch } from 'lucide-react'
import Select from './Select'
import { Composer } from './session'
import { api, loadTasks, useMe, useRepos } from './api'
import { blend, getPrefs, tone, useHacker } from './prefs'
import { dots, mix, poses, scene } from './Worker'

const ideas = {
  '': ['Напиши скрипт, который считает слова в файле', 'Сделай простую страницу-визитку', 'Объясни на примере, как работает async'],
  repo: ['Найди слабые места и предложи, что починить', 'Прогони тесты и почини упавшие', 'Опиши проект в README'],
}
// Последнее узнанное слово решает, чем занят кабан.
const words = [
  ['find', /найд|найт|ищ|поищ|где |отыщ|find|search/gi, 'Ищем? Лупа уже со мной'],
  ['run', /тест|прогон|запуст|провер|test|run/gi, 'Разминаюсь перед тестами'],
  ['read', /чита|readme|опиш|описа|объясн|документ|разбер|read|docs/gi, 'Сначала почитаю'],
  ['edit', /почин|исправ|добав|сдела|напиш|перепиш|удал|обнов|fix|add/gi, () => `${getPrefs().pet === 'corgi' ? 'Лапы' : 'Копыта'} на клавиатуре`],
  ['say', /\?|почему|зачем|как лучше|план|подума|why/gi, 'Хм, надо подумать'],
]
function guess(text) {
  let best = null, at = -1
  for (const [act, re, line] of words) for (const m of text.matchAll(re)) if (m.index >= at) { at = m.index; best = { act, line: typeof line === 'function' ? line() : line } }
  return best || (text.trim() ? { act: 'idle', line: 'Слушаю, продолжай' } : { act: 'idle', line: 'Жду задачу' })
}
// На табло помещаются последние слова.
function board(text) {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= 14) return t
  let out = ''
  for (const w of t.split(' ').reverse()) { if ((w + ' ' + out).length > 15 && out) break; out = out ? `${w} ${out}` : w }
  return out.slice(-15)
}

const last = () => { try { const t = sessionStorage.getItem('caban.draft'); sessionStorage.removeItem('caban.draft'); return t ? { text: t } : null } catch { return null } }

export default function NewTask() {
  const me = useMe(), repos = useRepos()
  const [err, setErr] = useState('')
  const room = useRef(null), canvas = useRef(null), desk = useRef(null)
  const live = useRef({ text: '', act: 'idle', typed: -9e9, active: performance.now(), born: performance.now(), mx: 0, my: 0, run: 0 })
  const [text, setText] = useState('')
  const [repo, setRepo] = useState('')
  const [hover, setHover] = useState('')
  const [draft] = useState(last)
  const [fill, setFill] = useState(draft)
  const [asleep, setAsleep] = useState(false)
  const [away, setAway] = useState(false)
  const shown = hover || text, mood = guess(shown), hacker = useHacker()
  useEffect(() => { live.current.active = performance.now(); setAsleep(false); live.current.draw?.() }, [hacker])

  useEffect(() => { const L = live.current; L.text = shown; L.act = mood.act; L.typed = L.active = performance.now(); setAsleep(false); L.draw?.() }, [shown])

  useEffect(() => {
    const c = canvas.current, g = c.getContext('2d'), tiny = document.createElement('canvas'), q = tiny.getContext('2d', { willReadFrequently: true })
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, L = live.current
    let raf = 0, last = 0, prev = null, nap = false
    const who = (getPrefs().nick.trim() || getPrefs().name.trim().split(' ')[0]), hail = who && who.length < 11 ? `Привет, ${who}` : 'Что чиним?'
    const draw = (ts) => {
      const w = c.clientWidth, h = c.clientHeight, u = w < 640 ? 4 : w < 900 ? 5.5 : 7
      if (!w || !h) return
      const d = Math.min(devicePixelRatio || 1, 2), GW = Math.floor(w / u), GH = Math.floor(h / u), t = still ? 0.6 : ts / 1000
      if (c.width !== Math.floor(w * d) || c.height !== Math.floor(h * d)) { c.width = Math.floor(w * d); c.height = Math.floor(h * d) }
      if (tiny.width !== GW || tiny.height !== GH) { tiny.width = GW; tiny.height = GH }
      const floor = Math.round((desk.current.getBoundingClientRect().top - room.current.getBoundingClientRect().top) / u)
      const gone = L.run ? (ts - L.run) / 1000 : 0
      q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, GW, GH)

      // Табло на стене: свежие буквы жёлтые, потом остывают.
      const words = board(L.text) || hail, space = floor - 52
      if (space > 9) {
        const heat = L.text ? Math.max(0.3, 1 - (ts - L.typed) / 2600) : 0.34 + Math.sin(t * 1.4) * 0.04
        const size = Math.min(space * 0.86, 40, (GW * 0.94) / (words.length * 0.6))
        q.font = `600 ${size}px "Geist Mono Variable", monospace`; q.textAlign = 'center'; q.textBaseline = 'middle'
        q.fillStyle = blend(tone.ink, tone.brand, 0.08 + heat * 0.92)
        q.fillText(words, GW / 2, space / 2 + 3)
      }

      const sleepy = !L.text && ts - L.active > 14000
      if (sleepy !== nap) { nap = sleepy; setAsleep(sleepy) }
      const act = L.run ? 'dash' : sleepy ? 'stop' : L.act
      const aim = poses[act](t, { x: L.mx, y: L.my, age: (ts - L.born) / 1000 })
      prev = prev && !still ? mix(prev, aim, act === 'run' || act === 'dash' || act === 'edit' ? 0.5 : 0.25) : aim
      const drop = still ? 0 : Math.max(0, 1 - (ts - L.born) / 420)
      q.setTransform(1, 0, 0, 1, Math.round(GW / 2 - 60 + gone * gone * GW * 1.3), Math.round(floor - 49 - drop * drop * 70))
      scene(q, act, t, prev, false)
      if (gone) for (let i = 0; i < 14; i++) { q.fillStyle = i % 2 ? blend(tone.ink, tone.fg, 0.5) : tone.dim; q.fillRect(40 - i * 7 - (t * 90) % 7, 46 - (i * 5) % 9, 2.4, 2.4) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
      dots(g, q, GW, GH, u)
    }
    L.draw = () => still && draw(performance.now())
    const tick = (ts) => { raf = requestAnimationFrame(tick); if (ts - last > 31) { last = ts; draw(ts) } }
    if (!still) raf = requestAnimationFrame(tick)
    const move = (e) => {
      const r = room.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
      room.current.style.setProperty('--x', `${x}px`); room.current.style.setProperty('--y', `${y}px`)
      L.mx = Math.max(-1, Math.min(1, (x / r.width - 0.5) * 2.4)); L.my = Math.max(-1, Math.min(1, (y / r.height - 0.5) * 2.4)); L.active = performance.now()
    }
    addEventListener('pointermove', move)
    const ro = new ResizeObserver(() => draw(performance.now())); ro.observe(c)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('pointermove', move); clearTimeout(L.timer) }
  }, [])

  useEffect(() => { if (draft) setText(draft.text) }, [draft])
  // Задача создаётся, пока он убегает. Если не вышло, возвращается вместе с текстом.
  const send = async (t, mode, model, files) => {
    if (away) return
    const back = (e) => { live.current.run = 0; live.current.born = performance.now(); setAway(false); setErr(e); setFill({ text: t }); setText(t) }
    if (!me.keys.length) return back(me.boss ? 'Сначала добавь ключ CabanLabs в настройках' : 'Попроси владельца команды добавить ключ')
    if (!model) return back('Твои ключи не открывают DeepSeek. Добавь подходящий ключ в настройках')
    setErr(''); setAway(true)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!calm) live.current.run = performance.now()
    try {
      const [task] = await Promise.all([api('/tasks', { text: t, files, model, repo, plan: mode === 'План', ask: getPrefs().ask, wishes: getPrefs().wishes }), new Promise((ok) => setTimeout(ok, calm ? 0 : 1050))])
      await loadTasks().catch(() => {})
      location.hash = `#/task/${task.id}`
      return true
    } catch (e) { back(e.message) }
  }
  // Стена из погасших лампочек: тот же шаг сетки, что и у рисунка.
  const lamps = (color) => ({ backgroundImage: `radial-gradient(circle, ${color} 22%, transparent 26%)`, backgroundSize: 'var(--u) var(--u)' })
  return (
    <div ref={room} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden [--u:4px] [container-type:inline-size]">
      <div aria-hidden="true" className="lamps absolute inset-0" style={lamps('var(--color-lamp)')} />
      <div aria-hidden="true" className="lamps absolute inset-0" style={{ ...lamps('color-mix(in srgb, var(--color-brand) 34%, var(--color-ink))'), maskImage: 'radial-gradient(circle 210px at var(--x,50%) var(--y,30%), #000, transparent)' }} />
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <h1 className="sr-only">Новая задача</h1>

      <div className="relative mt-auto w-full max-w-[820px] self-center px-4 pb-6 max-md:px-2 max-md:pb-[max(12px,env(safe-area-inset-bottom))] md:px-8 md:pb-10">
        <div ref={desk}>{!me.keys.length && <p className="mb-2 border border-brand bg-ink px-4 py-3 text-[14px]">{!me.team ? 'Чтобы я заработал, нужен твой ключ CabanLabs.' : me.boss ? 'Команде нужен свой ключ CabanLabs: из него оплачиваются общие задачи.' : 'Владелец команды ещё не добавил ключ CabanLabs.'} {me.boss && <a href="#/settings/agent" className="text-brand underline underline-offset-4">Добавить ключ</a>}</p>}<Composer rows={2} focus attach below commands={[{ name: 'settings', hint: 'Настройки', run: () => { location.hash = '#/settings' } }]} label="Запустить" fill={fill} onType={(v) => { setText(v); setErr('') }} onSend={send} placeholder="Опиши, что сделать" /></div>
        <div className="flex min-h-11 flex-wrap items-center gap-x-4 bg-ink px-1 text-[13px] text-faint">
          <p role="status" className={err ? 'text-del' : 'text-soft'}>{err ? <>{err}{/ключ/.test(err) && <> <a href="#/settings/agent" className="text-fg underline underline-offset-4">Открыть</a></>}</> : away ? 'Побежал!' : asleep ? matchMedia('(pointer: coarse)').matches ? 'Задремал. Коснись экрана' : 'Задремал. Пошевели мышкой' : hacker && !shown.trim() ? 'Капюшон надет. Жду задачу' : mood.line}</p>
          <Select label="Репозиторий" value={repo} onChange={(v) => { if (v === 'github') location.hash = '#/settings'; else setRepo(v) }} icon={<GitBranch size={13} />} className="ml-auto h-8 px-2 font-mono max-md:h-11 text-soft hover:bg-raise hover:text-fg"
            options={[{ value: '', label: 'Без репозитория' }, ...repos.map((r) => ({ value: r.name, label: r.name, note: r.private ? 'закрытый' : undefined })), ...(me.github ? [] : [{ value: 'github', label: 'Подключить GitHub', note: 'в настройках' }])]} />
        </div>
        <ul className="grid gap-px border border-line bg-line max-sm:-mx-2 max-sm:flex max-sm:gap-2 max-sm:overflow-x-auto max-sm:border-0 max-sm:bg-transparent max-sm:px-2 max-sm:[scrollbar-width:none] sm:grid-cols-3 [@media(max-height:480px)]:hidden">
          {ideas[repo ? 'repo' : ''].map((t) => <li key={t} className="max-sm:shrink-0"><button onClick={() => { setFill({ text: t }); setText(t); setHover('') }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(t)} onPointerLeave={() => setHover('')} onFocus={() => setHover(t)} onBlur={() => setHover('')}
            className="h-full w-full bg-ink px-4 py-3 text-left text-[14px] max-sm:border max-sm:border-line max-sm:whitespace-nowrap text-soft transition-colors hover:bg-brand hover:text-ink">{t}</button></li>)}
        </ul>
      </div>
      {/* Запуск: лампочки загораются волной от стола. */}
      <div aria-hidden="true" className="lamps pointer-events-none absolute inset-0 transition-[clip-path] duration-1000 ease-in" style={{ ...lamps('var(--color-brand)'), clipPath: `circle(${away ? 130 : 0}% at 50% 70%)` }} />
    </div>
  )
}
