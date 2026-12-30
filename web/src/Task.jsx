import { useContext, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Brain, Check, Clock, ChevronRight, Circle, Download, Ellipsis, ExternalLink, FileText, Globe, GitPullRequest, ListChecks, Loader2, Menu, Pencil, Search, Square, Terminal, Wrench } from 'lucide-react'
import Markdown, { Files } from './Markdown'
import Worker, { useFolded } from './Worker'
import Browser from './Browser'
import Compact from './Compact'
import { Composer, Count, Diff } from './session'
import { api, FREE, loadTasks, stateOf, useMe, useStream, nameOf } from './api'
import { setHere } from './prefs'

const verbs = { read: ['Читает', 'Прочитал', FileText], find: ['Ищет', 'Искал', Search], edit: ['Правит', 'Изменил', Pencil], run: ['Запускает', 'Запустил', Terminal], web: ['В браузере', 'Браузер', Globe], tool: ['Работает', 'Сделал', Wrench] }
const isStep = (i) => !!verbs[i.t]
const tint = { wait: 'text-faint', run: 'text-brand', ask: 'text-brand', done: 'text-add', stop: 'text-faint', bad: 'text-del' }
const icons = { wait: Clock, run: Loader2, ask: ListChecks, done: Check, stop: Square, bad: AlertTriangle }

export function State({ st, size = 14 }) {
  const Icon = icons[st.kind]
  return <Icon size={size} className={`shrink-0 ${tint[st.kind]} ${st.kind === 'run' ? 'animate-spin' : ''}`} />
}

const acts = { read: 'Читает', find: 'Ищет', edit: 'Правит', run: 'Запускает', web: 'Смотрит', tool: 'Работает' }
function moodOf(st, items) {
  if (st.kind === 'done') return { act: 'done', text: 'Готово, можно принимать' }
  if (st.kind === 'ask') return { act: 'say', text: 'Ждёт твоего «да»' }
  if (st.kind === 'bad') return { act: 'stop', text: 'Споткнулся' }
  if (st.kind === 'wait') return { act: 'idle', text: 'Ждёт своей очереди' }
  if (st.kind === 'stop') return { act: 'stop', text: 'Отдыхает' }
  const last = items.findLast((i) => isStep(i))
  return last?.live ? { act: last.t === 'tool' ? 'edit' : last.t === 'web' ? 'find' : last.t, text: `${acts[last.t]} ${last.cmd?.split('\n')[0] || last.label || ''}` } : { act: 'say', text: ['Готовит папку', 'Просыпается'].includes(st.label) ? st.label : 'Обдумывает' }
}

function Step({ s, live, onOpen }) {
  const [open, setOpen] = useState(false)
  const [now, past, Icon] = verbs[s.t], what = s.cmd ?? s.label ?? '', more = s.out !== undefined || what.includes('\n') || what.length > 60
  return (
    <div className="min-w-0 animate-rise">
      <button aria-expanded={more ? open : undefined} onClick={() => { if (more) setOpen(!open); if (s.t === 'edit') onOpen('diff', s.label) }} disabled={!more && s.t !== 'edit'}
        className="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-center gap-2.5 px-2 py-1.5 text-left text-[13px] text-soft transition-colors enabled:hover:bg-raise disabled:cursor-default max-md:py-2.5 max-md:text-[14px]">
        {live ? <Loader2 size={14} className="shrink-0 animate-spin text-brand" /> : <Icon size={14} className="shrink-0 text-faint" />}
        <span className="shrink-0">{live ? now : past}</span>
        <code className="truncate font-mono text-fg">{what.split('\n')[0]}</code>
        {!live && <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
          {s.plus !== undefined ? <Count f={s} /> : <span className={s.bad ? 'text-del' : s.t === 'run' ? 'text-add' : 'text-faint'}>{s.meta}</span>}
          {more && <ChevronRight size={13} className={`text-faint transition-transform ${open ? 'rotate-90' : ''}`} />}</span>}
      </button>
      {open && <pre className="mt-1 mb-2 max-h-80 overflow-auto bg-raise px-3 py-2.5 font-mono text-[12px] leading-[1.65] break-words whitespace-pre-wrap text-soft">{s.cmd && <span className="text-fg">$ {s.cmd}{'\n'}</span>}{s.out || (s.t === 'run' && !live ? '(нет вывода)' : '')}</pre>}
    </div>
  )
}

const marks = { done: <Check size={14} className="text-add" />, in_progress: <Loader2 size={14} className="animate-spin text-brand" />, todo: <Circle size={14} className="text-faint" /> }

// Приписку сервера о прикреплённых файлах показываем карточками.
const ATTACHED = /(?:^|\n\n)Прикреплённые файлы:\n((?:- uploads\/[^\n]+\n?)+)$/
function Said({ s }) {
  const base = useContext(Files), m = ATTACHED.exec(s.text), text = m ? s.text.slice(0, m.index) : s.text
  return (
    <div className="my-3 bg-raise px-4 py-3 text-[15px] leading-relaxed break-words first:mt-0">
      {s.by && <span className="mb-1 block text-[13px] text-faint">{s.by}</span>}
      {text && <p className="whitespace-pre-wrap">{text}</p>}
      {m && <ul className={`flex flex-wrap gap-2 ${text ? 'mt-2' : ''}`}>{m[1].trim().split('\n').map((l) => l.slice(2)).map((p) => <li key={p} className="max-w-full">
        <a href={`${base}?path=${encodeURIComponent(p)}`} download className="flex items-center gap-2 border border-line bg-panel px-2.5 py-1.5 text-[13px] text-soft hover:text-fg"><FileText size={13} className="shrink-0" /><span className="truncate">{p.slice(8)}</span></a></li>)}</ul>}
    </div>
  )
}

function Item({ s, live, active, onOpen, onRetry }) {
  if (s.t === 'user') return <Said s={s} />
  if (s.t === 'note') return <p className="my-2 flex items-center gap-3 text-[13px] text-faint"><i className="h-px flex-1 bg-line" />{s.text}<i className="h-px flex-1 bg-line" /></p>
  if (s.t === 'say') return <div className="animate-rise py-2"><Markdown text={s.text} /></div>
  if (s.t === 'think') return <details className="py-1 text-[13px] text-soft"><summary className="flex w-fit items-center gap-2.5"><Brain size={14} className="text-faint" />Обдумал</summary><p className="mt-1 mb-2 border-l border-line pl-3 whitespace-pre-wrap">{s.text}</p></details>
  if (s.t === 'todo') return <ul className="my-2 grid gap-2 border border-line px-4 py-3 text-[14px]">{s.list.map((t, k) => <li key={k} className={`flex items-center gap-3 ${t.status === 'done' ? 'text-faint' : ''}`}><span className="shrink-0">{t.status === 'in_progress' && !active ? marks.todo : marks[t.status] || marks.todo}</span>{t.title}</li>)}</ul>
  if (s.t === 'error') return <div role="alert" className="my-3 animate-rise border border-del/50 px-4 py-3 text-[14px]">
    <p className="flex items-center gap-2.5"><AlertTriangle size={15} className="shrink-0 text-del" />{s.text}</p>
    <div className="mt-2 flex flex-wrap items-start gap-x-5 gap-y-2 text-[13px]">{onRetry && <button onClick={onRetry} className="underline underline-offset-4 hover:text-brand">Попробовать ещё раз</button>}
      {/ключ/i.test(s.text) && <a href="#/settings/agent" className="underline underline-offset-4 hover:text-brand">Открыть настройки</a>}
      {s.detail && <details className="min-w-0 text-soft"><summary>Подробности</summary><pre className="mt-2 font-mono text-xs break-words whitespace-pre-wrap">{s.detail}</pre></details>}</div>
  </div>
  return isStep(s) ? <Step s={s} live={live} onOpen={onOpen} /> : null
}

function Ask({ items, onAnswer, busy }) {
  return <div className="my-3 animate-rise border-2 border-brand p-4">
    <p className="text-[14px] text-soft">Агент просит разрешения</p>
    {items.map((i) => <code key={i.id} className="mt-2 block max-h-48 overflow-auto font-mono text-[14px] leading-relaxed break-words whitespace-pre-wrap">{i.cmd !== undefined ? <><span className="text-faint">$ </span>{i.cmd}</> : `${verbs[i.t][1]}: ${i.label}`}</code>)}
    <div className="mt-4 flex flex-wrap gap-2 max-md:[&>button]:h-12 max-md:[&>button]:flex-1 max-md:[&>button]:px-2 max-md:[&>button]:text-[14px] max-md:[&>button]:whitespace-nowrap"><button disabled={busy} onClick={() => onAnswer(false)} className="h-9 bg-fg px-4 text-[13px] font-medium text-ink hover:bg-brand disabled:opacity-50">Запретить</button>
      <button disabled={busy} onClick={() => onAnswer(true)} className="h-9 bg-raise px-4 text-[13px] hover:bg-line disabled:opacity-50">Разрешить один раз</button></div>
  </div>
}

function Work({ task, items, st, tab, setTab, focus, changes }) {
  const folded = useFolded(), box = useRef(null)
  const runs = items.filter((i) => i.t === 'run'), files = changes?.files || []
  const shots = items.filter((i) => i.shot), shot = shots.at(-1)?.id
  useEffect(() => { if (shot) setTab('web') }, [shot]) // агент открыл или поменял страницу: показываем
  useEffect(() => { if (tab === 'diff' && focus) box.current?.querySelector(`[data-file="${CSS.escape(focus.path)}"]`)?.scrollIntoView({ block: 'start' }) }, [focus, tab])
  useEffect(() => { if (tab === 'term') box.current.scrollTop = box.current.scrollHeight }, [tab, runs.length])
  const Tab = ({ id, children, n }) => <button role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px h-full shrink-0 border-b px-1 transition-colors ${tab === id ? 'border-fg text-fg' : 'border-transparent text-faint hover:text-soft'}`}>{children}{n > 0 && <span className="ml-1.5 text-faint tabular-nums">{n}</span>}</button>
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-panel">
      <div role="tablist" className="flex h-11 shrink-0 items-center gap-4 overflow-x-auto border-b border-line px-4 text-[13px] max-md:gap-5 max-md:text-[14px]">
        <Tab id="diff" n={files.length}>Изменения</Tab><Tab id="term" n={runs.length}>Терминал</Tab>{shots.length > 0 && <Tab id="web">Браузер</Tab>}{changes?.page && <Tab id="page">Страница</Tab>}
        {files.length > 0 && <a href={`/api/tasks/${task.id}/zip`} download className="ml-auto flex shrink-0 items-center gap-1.5 text-soft hover:text-fg max-md:h-11 max-md:px-1"><Download size={16} /><span className="max-md:sr-only">Скачать</span></a>}
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'diff' && (files.length ? files.map((f) => <div key={f.path} data-file={f.path}><Diff file={f} /></div>) : <p className="p-4 text-[13px] text-faint">Правки появятся здесь.</p>)}
        {tab === 'web' && <Browser shots={shots} live={st.kind === 'run'} />}
        {tab === 'term' && <div className="p-4 font-mono text-[12.5px] leading-[1.75]">
          {!runs.length && <p className="font-sans text-[13px] text-faint">Команд пока не было.</p>}
          {runs.map((r) => <div key={r.id} className="mb-4"><p className="break-words whitespace-pre-wrap"><span className="text-faint">$ </span>{r.cmd}{r.live && st.kind === 'run' && <i className="ml-1 inline-block h-[1em] w-[.5em] translate-y-[.15em] animate-pulse bg-fg" />}</p>
            {r.out && <pre className="break-words whitespace-pre-wrap text-soft">{r.out}</pre>}{r.bad && <p className="text-del">{r.meta}</p>}</div>)}
        </div>}
        {tab === 'page' && changes?.page && <div className="relative h-full min-h-72 bg-white"><iframe key={changes.at} title="Страница, которую сделал агент" src={changes.page} sandbox="allow-scripts allow-forms allow-modals" className="h-full w-full border-0" />
          <a href={changes.page} target="_blank" rel="noreferrer noopener" aria-label="Открыть в новой вкладке" className="absolute right-3 bottom-3 grid size-9 place-items-center border border-line bg-panel hover:bg-raise"><ExternalLink size={15} /></a></div>}
      </div>
      <div className="shrink-0 border-t border-line transition-[height] max-md:hidden duration-700 ease-[cubic-bezier(.16,1,.3,1)]" style={{ height: folded ? 45 : files.length || tab !== 'diff' ? '34%' : '60%' }}><Worker {...moodOf(st, items)} className="h-full" /></div>
    </div>
  )
}

export default function Task({ task, onSettings, onMenu }) {
  const id = task.id
  const [turn, setTurn] = useState(0)
  const live = useStream(id, turn), { items, tokens } = live
  // Место в очереди и пробуждение знает список задач, остальное знает лента.
  const status = ['queued', 'waking'].includes(task.status) ? task.status : live.status === 'asleep' && !['running', 'setup'].includes(task.status) && items.length > 1 ? task.status : live.status
  const st = stateOf(status, task.phase, !items.some((i) => i.t !== 'user'), task.place)
  const [tab, setTab] = useState('diff'), [view, setView] = useState('chat'), [focus, setFocus] = useState(null)
  const [changes, setChanges] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const box = useRef(null), stick = useRef(true), folded = useFolded()
  // Размер разговора рядом с порогом: видно, когда начнётся автокомпакт.
  const limit = useMe()?.compact, k = Math.round(tokens / 1000)
  const weight = items.length > 1 && (limit ? `${k} из ${Math.round(limit / 1000)} тыс. токенов` : tokens > 0 && `${k} тыс. токенов`)
  const [later, setLater] = useState(false)
  const running = st.kind === 'run', queued = st.kind === 'wait'
  const [said, setSaid] = useState(null)
  // После одобрения плана начинается новый разговор: лента открывается заново.
  const phase = useRef(task.phase)
  useEffect(() => { if (phase.current !== task.phase) { phase.current = task.phase; setTurn((n) => n + 1) } }, [task.phase])
  // Отправленный текст виден сразу, пока до него не дошла очередь.
  const users = items.filter((i) => i.t === 'user').length, heard = said && users > said.n
  useEffect(() => { if (heard) setSaid(null) }, [heard])

  // Правки перечитываем после каждого законченного шага, но не чаще раза в секунду.
  const finished = items.filter((i) => isStep(i) && !i.live).length
  useEffect(() => {
    if (!status || ['setup', 'failed', 'queued', 'waking', 'asleep'].includes(status) || live.status === 'asleep') return
    let off = false
    const t = setTimeout(() => api(`/tasks/${id}/changes`).then((c) => !off && setChanges({ ...c, at: Date.now() }), () => {}), 700)
    return () => { off = true; clearTimeout(t) }
  }, [id, finished, st.kind, live.status === 'asleep'])
  useEffect(() => { loadTasks().catch(() => {}) }, [live.status])
  // Лента едет вниз сама, пока человек не прокрутил её вверх.
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight }, [items, st.kind])

  const act = async (name, f) => { if (busy) return; setBusy(name); setErr(''); try { return await f() } catch (e) { setErr(e.message) } finally { setBusy('') } }
  const send = (t, mode, model, files) => { stick.current = true; return act('say', () => api(`/tasks/${id}/say`, { text: t, files }).then(() => { setSaid({ text: t || 'Файлы отправлены', n: users }); loadTasks().catch(() => {}); return true })) }
  // Модель чата меняется в любой момент: сервер подставит новую в следующий же запрос.
  const [chosen, setChosen] = useState(null), model = chosen ?? task.model
  const change = (m) => { setChosen(m); setErr(''); api(`/tasks/${id}`, { model: m }, 'PATCH').then(loadTasks).catch((e) => setErr(e.message)).finally(() => setChosen(null)) }
  useEffect(() => { setHere(model === FREE) }, [model])
  useEffect(() => () => setHere(null), [])
  const compact = () => { stick.current = true; return act('compact', () => api(`/tasks/${id}/compact`, {}).then((r) => setLater(!!r.later))) }
  useEffect(() => { if (live.compact || !running) setLater(false) }, [!!live.compact, running])
  const stop = () => act('stop', () => api(`/tasks/${id}/stop`, {}).then(loadTasks))
  const resume = () => act('resume', () => api(`/tasks/${id}/resume`, {}).then(loadTasks))
  const approve = () => act('run', async () => { await api(`/tasks/${id}/run`, {}); await loadTasks() })
  const pr = () => act('pr', async () => { await api(`/tasks/${id}/pr`, {}); await loadTasks() })
  const stopRef = useRef(stop); stopRef.current = stop
  useEffect(() => {
    if (!running) return
    const k = (e) => e.key === 'Escape' && !e.defaultPrevented && stopRef.current()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [running])

  const asked = status === 'waiting_for_confirmation' ? items.filter((i) => isStep(i) && i.live) : []
  const lastError = items.findLast((i) => i.t === 'error')
  const show = (t) => { setTab(t); setView('work') }
  const commands = [
    { name: 'compact', hint: 'Сжать разговор, чтобы влезал в память', run: compact },
    { name: 'new', hint: 'Новый чат', run: () => { location.hash = '#/new' } },
    ...(running ? [{ name: 'stop', hint: 'Остановить агента', run: stop }] : []),
    { name: 'chat', hint: 'Переименовать, права, удалить', run: onSettings },
    { name: 'diff', hint: 'Показать изменения', run: () => show('diff') },
    { name: 'terminal', hint: 'Показать терминал', run: () => show('term') },
    ...(changes?.files.length ? [{ name: 'download', hint: 'Скачать все файлы архивом', run: () => { location.href = `/api/tasks/${id}/zip` } }] : []),
    ...(task.repo && !running ? [{ name: 'pr', hint: 'Создать Pull Request', run: pr }] : []),
  ]
  return (
    <Files.Provider value={`/api/tasks/${id}/file`}>
    <div className="flex min-h-0 min-w-0 flex-1 animate-rise flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-line px-5 max-lg:pl-1.5 max-md:flex-wrap max-md:gap-x-1 max-md:gap-y-0 max-md:border-b-0 max-md:pr-1.5">
        <button onClick={onMenu} aria-label="Список чатов" className="grid size-11 shrink-0 place-items-center text-soft hover:text-fg lg:hidden"><Menu size={20} /></button>
        <div className="min-w-0 flex-1 max-md:basis-[calc(100%-6.5rem)]"><h1 className="truncate text-[14px] font-medium max-md:text-[15px]">{task.title}</h1>
          <p className="flex items-center gap-1.5 text-[13px] text-soft md:hidden"><State st={st} size={13} /><span className="truncate">{st.label}{weight && ` · ${weight}`}{task.repo && ` · ${task.repo}`}</span></p>
          <p className="truncate font-mono text-xs text-faint max-md:hidden">{task.repo ? `${task.repo} / ${task.branch}` : 'без репозитория'} · {nameOf(model)}{weight && ` · ${weight}`}</p></div>
        <span role="status" className="flex shrink-0 items-center gap-1.5 text-[13px] text-soft max-md:sr-only"><State st={st} />{st.label}</span>
        {task.pr ? <a href={task.pr} target="_blank" rel="noreferrer noopener" className="flex h-9 shrink-0 items-center gap-2 bg-raise px-3 text-[13px] text-add hover:bg-line max-md:order-last max-md:mx-2.5 max-md:mb-2 max-md:h-11 max-md:flex-1 max-md:justify-center"><GitPullRequest size={14} />Pull Request</a> : null}
        {task.repo && !running && !queued && task.phase === 'code' && changes?.files.length > 0 && <button onClick={pr} disabled={!!busy} className="flex h-9 shrink-0 items-center gap-2 bg-brand px-4 text-[13px] font-medium text-ink transition-colors hover:bg-fg disabled:opacity-60 max-md:order-last max-md:mx-2.5 max-md:mb-2 max-md:h-11 max-md:flex-1 max-md:justify-center max-md:text-[15px]">{busy === 'pr' ? 'Отправляем' : task.pr ? 'Обновить' : 'Создать PR'}</button>}
        <button onClick={onSettings} aria-label="Настройки чата" className="grid size-9 shrink-0 place-items-center text-faint hover:bg-raise hover:text-fg max-md:size-11 max-md:text-soft"><Ellipsis size={18} /></button>
      </header>
      {err && <p role="alert" className="flex shrink-0 items-center gap-3 border-b border-line bg-raise px-5 py-2.5 text-[13px]"><AlertTriangle size={14} className="shrink-0 text-del" />{err}<button onClick={() => setErr('')} className="ml-auto text-soft hover:text-fg">Скрыть</button></p>}
      <div className="grid shrink-0 grid-cols-2 border-b border-line text-[14px] md:hidden">
        {[['chat', 'Чат'], ['work', 'Результат']].map(([v, t]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`-mb-px h-11 border-b-2 transition-colors ${view === v ? 'border-brand text-fg' : 'border-transparent text-faint'}`}>{t}{v === 'work' && changes?.files.length > 0 && <span className="ml-1.5 text-faint tabular-nums">{changes.files.length}</span>}</button>)}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={`min-h-0 min-w-0 flex-1 flex-col md:flex ${view === 'chat' ? 'flex' : 'hidden'}`}>
          <div ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 max-md:px-4 max-md:py-4">
            {items.filter((s) => !asked.includes(s)).map((s) => <Item key={s.id} s={s} active={running} live={s.live && running} onOpen={(t, path) => { setTab(t); setFocus({ path }); setView('work') }} onRetry={s === lastError && status === 'error' ? resume : null} />)}
            {said && !heard && <p className="my-3 bg-raise px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap opacity-60">{said.text}</p>}
            {(busy === 'compact' || later) && !live.compact && <p className="flex items-center gap-2.5 py-1.5 text-[13px] text-faint"><Loader2 size={14} className="animate-spin text-brand" />{later ? 'Сожму разговор сразу после этого шага и продолжу' : 'Готовлюсь сжать разговор'}</p>}
            {task.error && status !== 'failed' && <p role="alert" className="my-3 flex items-center gap-2.5 text-[14px]"><AlertTriangle size={15} className="shrink-0 text-del" />{task.error}</p>}
            {queued && <div className="my-3 flex animate-rise flex-wrap items-center gap-x-4 gap-y-2 border border-line px-4 py-3 text-[14px]"><Clock size={15} className="shrink-0 text-brand" /><span>{task.place > 1 ? `Перед тобой в очереди: ${task.place - 1}` : 'Ты следующий'}<span className="block text-[13px] text-faint">Запустится само, вкладку можно закрыть</span></span><button onClick={stop} className="ml-auto text-[13px] text-soft underline underline-offset-4 hover:text-fg">Выйти из очереди</button></div>}
            {running && !live.compact && !items.some((i) => isStep(i) && i.live) && <p className="flex items-center gap-2.5 py-1.5 text-[13px] text-faint"><Loader2 size={14} className="animate-spin text-brand" />{status === 'waking' ? 'Включаю песочницу, секунд 15' : status === 'setup' ? (task.repo ? 'Скачиваю репозиторий' : 'Готовлю папку') : 'Думает'}</p>}
            {asked.length > 0 && <Ask items={asked} busy={!!busy} onAnswer={(ok) => act('answer', () => api(`/tasks/${id}/answer`, { ok }))} />}
            {st.plan && <div className="my-3 flex animate-rise flex-wrap items-center gap-3 border border-line p-3"><button onClick={approve} disabled={!!busy} className="h-9 bg-brand px-4 text-[13px] font-medium text-ink transition-colors hover:bg-fg disabled:opacity-60 max-md:h-12 max-md:w-full max-md:text-[15px]">{busy === 'run' ? 'Начинаем' : 'Выполнить план'}</button><span className="text-[13px] text-faint">или напиши ниже, что поменять. Файлы пока не тронуты</span></div>}
            {status === 'paused' && <p className="mt-3 text-[13px] text-faint">Остановлено. <button onClick={resume} className="text-fg underline underline-offset-4">Продолжить</button></p>}
            {status === 'stuck' && <p className="mt-3 text-[13px] text-faint">Агент ходит по кругу и остановился. Подскажи ему, что делать.</p>}
            {live.status === 'asleep' && !queued && !running && <p className="mt-3 text-[13px] text-faint">Песочница уснула без дела. Напиши что-нибудь, и она проснётся, файлы на месте.</p>}
            {status === 'lost' && <p className="mt-3 text-[13px] text-faint">Нет связи с песочницей. Лента обновится сама, когда она ответит.</p>}
          </div>
          <Worker {...moodOf(st, items)} className={`shrink-0 transition-[height] duration-500 md:hidden [@media(max-height:560px)]:hidden ${folded ? 'h-11' : 'h-36'}`} />
          <Compact now={live.compact} />
          {status !== 'failed' && <div className="shrink-0 p-4 pt-0 max-md:px-2 max-md:pb-[max(8px,env(safe-area-inset-bottom))]"><Composer plain attach onModel={change} commands={commands} placeholder={st.plan ? 'Что поменять в плане?' : running ? 'Добавь на ходу, агент прочитает' : 'Уточни или попроси доделать'} running={running && !['setup', 'waking'].includes(status)} onStop={stop} onSend={send} /></div>}
        </div>
        <div className={`min-h-0 min-w-0 flex-[1.15] border-line md:flex md:border-l ${view === 'work' ? 'flex' : 'hidden'}`}><Work task={task} items={items} st={st} tab={tab === 'page' && !changes?.page ? 'diff' : tab} setTab={setTab} focus={focus} changes={changes} /></div>
      </div>
    </div>
    </Files.Provider>
  )
}
