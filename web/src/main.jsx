import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Ellipsis, Menu, Users, X, Loader2, Plus, Settings as Gear, Trash2 } from 'lucide-react'
import './app.css'
import Login from './Login'
import Logo from './Logo'
import Select from './Select'
import Settings from './Settings'
import ChatDialog from './ChatDialog'
import NewTask from './NewTask'
import Scene from './Scene'
import Rules, { Consent } from './Rules'
import Task, { State } from './Task'
import { api, enter, go, hello, setMe, stateOf, useMe, usePoll, useTasks } from './api'
import { sessions } from './demo'
import { Closing, Control, Demo, How } from './blocks'
import { Composer } from './session'

const links = [['demo', 'В работе'], ['how', 'Как это работает'], ['control', 'Контроль']]

const look = {}
if (import.meta.env.DEV) window.look = look

function Home() {
  const me = useMe()
  const pad = 'px-5 md:px-10 lg:pr-14 lg:pl-[240px]'
  // Текст с главной не теряется, даже если сначала придётся войти.
  const go = async (t) => { try { sessionStorage.setItem('caban.draft', t) } catch {} await look.launch?.(); location.hash = '#/new' }
  const caption = 'max-w-[22ch] font-mono text-[clamp(1.5rem,3.2vw,2.6rem)] leading-[1.12] tracking-[-0.035em] text-balance'
  return (
    <div>
      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-5 max-lg:bg-gradient-to-b max-lg:from-ink max-lg:to-transparent lg:inset-x-auto lg:left-0 lg:h-dvh lg:w-[220px] lg:flex-col lg:items-start lg:justify-start lg:gap-8 lg:pr-0 lg:pl-7 lg:py-7">
        <a href="#/"><Logo /></a>
        <nav className="hidden flex-col gap-2.5 font-mono text-[14px] lg:flex">
          {links.map(([id, t], i) => <button key={id} onClick={() => document.getElementById(id).scrollIntoView()} className="group text-left text-soft hover:text-fg"><span className="mr-2.5 text-faint group-hover:text-brand">[{i + 1}]</span>{t}</button>)}
        </nav>
        <div className="flex gap-5 text-[14px] text-soft lg:mt-auto lg:flex-col lg:gap-2.5">{!me && <a href="#/login" className="hover:text-fg">Войти</a>}<a href="#/settings" className="hover:text-fg max-sm:hidden">Настройки</a><a href="#/new" className={`flex items-center gap-1.5 hover:text-fg ${me ? '' : 'max-sm:hidden'}`}>Рабочий экран<ArrowRight size={14} /></a></div>
      </header>

      <Scene look={look}>
        <div className={`flex h-full flex-col justify-end pb-6 lg:pb-10 ${pad}`}>
          <h1 className="font-mono text-[clamp(2.1rem,min(10.6vw,9.4vh),6rem)] lg:text-[clamp(2.1rem,min(6.6vw,9.4vh),6.2rem)] leading-[0.98] tracking-[-0.055em]">Кабан<br />пишет код,<br />пока ты занят</h1>
          <p className="mt-4 mb-5 max-w-[46ch] lg:mt-5 lg:mb-7 text-[17px] leading-relaxed text-soft text-pretty">Опиши задачу обычными словами. Агент внесёт правки, прогонит тесты и вернёт готовый diff.</p>
          <div className="max-w-[860px]"><Composer plain label="Запустить" onSend={go} example={sessions[0].prompt} placeholder={sessions[0].prompt} /></div>
        </div>
        <div className={`flex h-full items-end pb-[12vh] ${pad}`}><p className={caption}>Находит строку, из-за которой всё сломалось</p></div>
        <div className={`flex h-full items-end pb-[12vh] ${pad}`}><p className={caption}>14 тестов прошли. Тебе осталось принять правки</p></div>
      </Scene>

      <main><Demo /><How /><Control /></main>
      <Closing />
    </div>
  )
}

function Gate({ children }) {
  const me = useMe()
  useEffect(() => { if (me === null) location.hash = '#/login' }, [me])
  if (me === false) return <Middle><p>Сервер не отвечает.</p><button onClick={() => { setMe(undefined); hello() }} className="mt-4 h-10 bg-brand px-4 font-medium text-ink hover:bg-fg">Попробовать ещё раз</button></Middle>
  return me ? <>{children}{!me.agreed.rules && <Consent key={me.mail} />}</> : null
}
const Middle = ({ children }) => <div className="grid min-h-0 flex-1 place-items-center p-8 text-center text-[15px] text-soft max-lg:min-h-[50dvh]"><div>{children}</div></div>

const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`

// Предупреждение о заброшенной песочнице.
function Expiry() {
  const me = useMe(), [err, setErr] = useState('')
  if (!me.expires && !me.gone) return null
  const days = Math.max(0, Math.ceil((me.expires * 1000 - Date.now()) / 864e5))
  const keep = () => api('/keep', {}).then(setMe, (e) => setErr(e.message))
  return <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-raise px-5 py-3 text-[14px]">
    <p className="min-w-0 flex-1 basis-72">{me.gone ? 'Песочницу удалили: ей не пользовались три недели. Аккаунт и ключи на месте, новая появится с первой задачей.' : <>Песочницей не пользовались две недели. {days ? `Через ${plural(days, 'день', 'дня', 'дней')}` : 'Сегодня'} она удалится вместе с задачами и файлами.</>}{err && <span className="block text-del">{err}</span>}</p>
    <button onClick={keep} className="h-9 bg-brand px-4 text-[13px] font-medium text-ink hover:bg-fg">{me.gone ? 'Понятно' : 'Не удалять'}</button>
  </div>
}

function Spaces({ className }) {
  const me = useMe()
  if (!me.teams.length) return null
  const mine = me.team ? me.teams.length && 'me' : me.space
  const options = [{ value: mine, label: 'Личное' }, ...me.teams.map((t) => ({ value: t.n, label: t.name }))]
  return <Select label="Пространство" icon={<Users size={14} className="shrink-0 text-faint" />} value={me.team ? me.space : mine} options={options} onChange={(v) => go(v === 'me' ? 0 : v).catch(() => {})} className={className} />
}

// Ссылка в команду: вошедшего сразу добавляет, остальных сначала знакомит.
function JoinTeam({ code }) {
  const me = useMe(), [err, setErr] = useState('')
  useEffect(() => {
    // Без аккаунта в команду не попасть: запоминаем ссылку и возвращаемся сюда после входа.
    try { if (me === null) sessionStorage.setItem('caban.team', code); else if (me) sessionStorage.removeItem('caban.team') } catch { /* хранилище закрыто */ }
    if (me === null) location.hash = '#/login'
    if (me) api('/teams/join', { code }).then((r) => { enter(r); location.hash = '#/new' }, (e) => setErr(e.message))
  }, [!me, code])
  return <div className="flex min-h-dvh"><Middle>{err ? <>{err}<br /><a href="#/new" className="mt-4 inline-block text-fg underline underline-offset-4">К задачам</a></> : <Loader2 className="animate-spin text-brand" />}</Middle></div>
}

function Workspace({ id }) {
  const tasks = useTasks(), bad = usePoll()
  const swipe = useRef(0)
  const [menu, setMenu] = useState(false), [edit, setEdit] = useState(null), [removing, setRemoving] = useState(false), [pop, setPop] = useState(null)
  const settings = (chat, del = false) => { setRemoving(del); setEdit(chat); setPop(null); setMenu(false) }
  // Меню строки: по кнопке «⋯» или правым кликом.
  const openMenu = (e, chat) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(), mouse = e.type === 'contextmenu'; setPop({ id: chat, x: Math.max(8, Math.min(mouse ? e.clientX : r.right - 190, innerWidth - 198)), y: Math.min(mouse ? e.clientY : r.bottom + 4, innerHeight - 100) }) }
  useEffect(() => {
    if (!pop) return
    const k = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPop(null) } }
    const shut = () => setPop(null)
    addEventListener('keydown', k, true); addEventListener('resize', shut)
    return () => { removeEventListener('keydown', k, true); removeEventListener('resize', shut) }
  }, [pop])
  useEffect(() => { setMenu(false) }, [id])
  useEffect(() => {
    if (!menu) return
    const k = (e) => { if (e.key === 'Escape') { e.preventDefault(); setMenu(false) } }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [menu])
  const task = tasks?.find((t) => t.id === id)
  const edited = tasks?.find((t) => t.id === edit)
  const list = tasks?.length ? tasks.map((t) => <div key={t.id} onContextMenu={(e) => openMenu(e, t.id)} className="group relative shrink-0"><a href={`#/task/${t.id}`} aria-current={t.id === id ? 'page' : undefined} className={`flex items-start gap-2.5 py-2 pr-10 pl-2.5 transition-colors max-lg:gap-3 max-lg:py-3 max-lg:pr-12 max-lg:pl-3 ${t.id === id ? 'bg-raise' : 'text-soft hover:bg-panel'}`}>
    <span className="pt-0.5"><State st={stateOf(t.status, t.phase, false, t.place)} size={13} /></span><span className="min-w-0"><span className="block truncate text-[13px] max-lg:text-[15px]">{t.title}</span><span className="block truncate font-mono text-xs text-faint">{t.by ? `${t.by} · ` : ''}{t.repo || 'без репозитория'}</span></span></a>
    <button type="button" onClick={(e) => openMenu(e, t.id)} aria-haspopup="menu" aria-label={`Меню чата «${t.title}»`} className={`absolute top-1/2 right-1 grid size-8 max-lg:size-11 max-lg:right-0 -translate-y-1/2 place-items-center text-faint hover:bg-line hover:text-fg focus-visible:opacity-100 lg:group-hover:opacity-100 ${t.id === id || pop?.id === t.id ? '' : 'lg:opacity-0'}`}><Ellipsis size={16} /></button></div>)
    : tasks && <p className="px-2.5 py-2 text-[13px] text-faint max-lg:px-3 max-lg:text-[15px]">Задач пока нет</p>
  return (
    <div className="relative flex h-dvh animate-arrive flex-col lg:flex-row">
      {/* На телефоне это шторка слева, на компьютере постоянная колонка. */}
      <div aria-hidden="true" onClick={() => setMenu(false)} className={`absolute inset-0 z-30 bg-ink/75 transition-opacity duration-300 lg:hidden ${menu ? '' : 'pointer-events-none opacity-0'}`} />
      <aside onTouchStart={(e) => { swipe.current = e.touches[0].clientX }} onTouchEnd={(e) => { if (e.changedTouches[0].clientX - swipe.current < -60) setMenu(false) }}
        className={`flex shrink-0 flex-col border-line max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-[min(330px,87vw)] max-lg:border-r max-lg:bg-ink max-lg:px-3 max-lg:pt-2 max-lg:pb-[max(8px,env(safe-area-inset-bottom))] max-lg:transition-[translate,visibility] max-lg:duration-300 max-lg:ease-[cubic-bezier(.16,1,.3,1)] lg:w-60 lg:items-stretch lg:border-r lg:p-4 ${menu ? '' : 'max-lg:invisible max-lg:-translate-x-full'}`}>
        <div className="flex items-center justify-between max-lg:h-12 max-lg:pl-3"><a href="#/" className="lg:px-2 lg:pt-1 lg:pb-5"><Logo /></a>
          <button onClick={() => setMenu(false)} aria-label="Закрыть список" className="grid size-11 place-items-center text-soft hover:text-fg lg:hidden"><X size={20} /></button></div>
        <Spaces className="h-9 border border-line px-2.5 text-[13px] hover:bg-raise max-lg:mt-2 max-lg:h-12 max-lg:px-3 max-lg:text-[15px] lg:mb-2" />
        <a href="#/new" onClick={() => setMenu(false)} className="flex h-9 shrink-0 items-center gap-2 border border-line px-3 text-[13px] hover:bg-raise max-lg:my-2 max-lg:h-12 max-lg:gap-3 max-lg:text-[15px] lg:mb-4"><Plus size={14} />Новая задача</a>
        <nav aria-label="Задачи" className="flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain max-lg:flex-1">{list}</nav>
        {bad && <p role="alert" className="px-2.5 text-[13px] text-del">{bad}</p>}
        <a href="#/settings" className="flex h-9 shrink-0 items-center gap-2.5 px-2.5 text-[13px] text-soft transition-colors hover:bg-panel hover:text-fg max-lg:mt-2 max-lg:h-12 max-lg:gap-3 max-lg:px-3 max-lg:text-[15px] lg:mt-auto"><Gear size={16} />Настройки</a>
      </aside>
      {!task && <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-1.5 lg:hidden">
        <button onClick={() => setMenu(true)} aria-expanded={menu} aria-label="Список чатов" className="grid size-11 place-items-center text-soft hover:text-fg"><Menu size={20} /></button><a href="#/"><Logo /></a></div>}
      {pop && <div className="fixed inset-0 z-50" onClick={() => setPop(null)} onContextMenu={(e) => { e.preventDefault(); setPop(null) }}>
        <div role="menu" style={{ left: pop.x, top: pop.y }} onClick={(e) => e.stopPropagation()} className="animate-pop absolute w-[190px] border border-line bg-panel p-1 text-[13px] shadow-[0_18px_40px_-12px_rgb(0_0_0/.55)]">
          <button role="menuitem" autoFocus onClick={() => settings(pop.id)} className="flex h-9 w-full items-center gap-2.5 px-2.5 hover:bg-raise max-lg:h-12 max-lg:text-[15px]"><Gear size={14} />Настройки чата</button>
          <button role="menuitem" onClick={() => settings(pop.id, true)} className="flex h-9 w-full items-center gap-2.5 px-2.5 text-del hover:bg-raise max-lg:h-12 max-lg:text-[15px]"><Trash2 size={14} />Удалить чат</button>
        </div>
      </div>}
      {edited && <ChatDialog key={edit} task={edited} current={edit === id} removing={removing} onClose={() => setEdit(null)} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col"><Expiry />{!id ? <NewTask /> : task ? <Task key={id} task={task} onSettings={() => settings(id)} onMenu={() => setMenu(true)} /> : <Middle>{tasks ? <>Такой задачи нет. Возможно, её удалили.<br /><a href="#/new" className="mt-4 inline-block text-fg underline underline-offset-4">Начать новую</a></> : bad || <Loader2 className="animate-spin text-brand" />}</Middle>}</div>
    </div>
  )
}

function App() {
  const [route, setRoute] = useState(location.hash)
  useEffect(() => {
    hello()
    const f = () => { setRoute(location.hash); scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  const door = route.match(/^#\/(login|join)(?:\/(\w+))?$/)
  if (door) return <Login join={door[1] === 'join'} code={door[2]} />
  if (route === '#/rules') return <Rules />
  const part = route.match(/^#\/settings(?:\/(\w+))?$/)
  if (part) return <Settings open={part[1]} />
  const crew = route.match(/^#\/team\/(\w+)$/)
  if (crew) return <JoinTeam key={crew[1]} code={crew[1]} />
  const open = route.match(/^#\/task\/(\w+)$/)
  if (open || route === '#/new' || route === '#/task') return <Gate><Workspace id={open?.[1]} /></Gate>
  return <Home />
}

createRoot(document.getElementById('root')).render(<App />)
