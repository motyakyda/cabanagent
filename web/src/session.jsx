import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, FileText, ListChecks, Loader2, Paperclip, Pencil, Search, Slash, Square, Terminal, X } from 'lucide-react'
import Worker, { actOf, useFolded } from './Worker'
import Select from './Select'
import { Sparks } from './Aliberated'
import { FREE, menu, modelOf, upload, useModels } from './api'
import { getPrefs, setFree, useFree } from './prefs'

export function usePlayback(session, { play = true, finished = false } = {}) {
  const total = session.steps.length
  const [i, setI] = useState(finished ? total : 0)
  const [stopped, setStopped] = useState(false)
  const running = play && !stopped && i < total
  const waiting = !play && i === 0
  useEffect(() => {
    if (!running) return
    const id = setTimeout(() => setI(i + 1), session.steps[i].ms)
    return () => clearTimeout(id)
  }, [i, running, session])
  return {
    i, running, stopped, waiting, done: i >= total,
    stop: () => setStopped(true),
    resume: () => setStopped(false),
    restart: () => { setI(0); setStopped(false) },
  }
}

function Typed({ text, live }) {
  const [n, setN] = useState(live ? 0 : text.length)
  useEffect(() => {
    if (!live) return setN(text.length)
    const id = setInterval(() => setN((v) => Math.min(v + 2, text.length)), 32)
    return () => clearInterval(id)
  }, [live, text])
  return <>{text.slice(0, n)}{live && <i className="ml-0.5 inline-block h-[1em] w-[.5em] translate-y-[.15em] bg-fg" />}</>
}

const verbs = { read: ['Читает', 'Прочитал', FileText], find: ['Ищет', 'Нашёл', Search], edit: ['Правит', 'Изменил', Pencil], run: ['Запускает', 'Запустил', Terminal] }

function Step({ s, session, live, onOpen }) {
  if (s.t === 'say') return <p className="animate-rise py-1.5 text-[15px] leading-relaxed text-pretty"><Typed text={s.text} live={live} /></p>
  const [now, past, Icon] = verbs[s.t]
  const f = s.t === 'edit' && session.files[s.file]
  return (
    <button onClick={() => onOpen(s.t === 'run' ? 'term' : 'diff')} disabled={s.t === 'read' || s.t === 'find'}
      className="animate-rise -mx-2 flex min-w-0 items-center gap-2.5 px-2 py-1.5 text-left text-[13px] text-soft transition-colors enabled:hover:bg-raise disabled:cursor-default">
      {live ? <Loader2 size={14} className="shrink-0 animate-spin text-brand" /> : <Icon size={14} className="shrink-0 text-faint" />}
      <span className="shrink-0">{live ? now : past}</span>
      <code className="truncate font-mono text-fg">{f ? f.path : s.label || s.cmd}</code>
      {!live && <span className="ml-auto shrink-0 font-mono text-xs tabular-nums">
        {f ? <Count f={f} /> : <span className={s.bad ? 'text-del' : s.t === 'run' ? 'text-add' : 'text-faint'}>{s.meta}</span>}
      </span>}
    </button>
  )
}

export const Count = ({ f }) => <><span className="text-add">+{f.plus}</span>{f.minus > 0 && <span className="ml-1.5 text-del">−{f.minus}</span>}</>

export function Timeline({ session, pb, onOpen = () => {}, onRun }) {
  const box = useRef(null)
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight }, [pb.i, pb.waiting])
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
      <p className="mb-4 bg-raise px-4 py-3 text-[15px] leading-relaxed">{session.prompt}</p>
      {pb.waiting && <div className="animate-rise border border-line">
        <p className="border-b border-line px-4 py-2.5 text-[13px] text-soft">План. Пока ничего не меняю</p>
        <ol className="px-4 py-2">{session.plan.map((t, n) => <li key={t} className="flex gap-3 py-1.5 text-[14px] leading-relaxed"><span className="font-mono text-faint tabular-nums">{n + 1}</span>{t}</li>)}</ol>
        <div className="flex flex-wrap items-center gap-3 border-t border-line p-3"><button onClick={onRun} className="h-9 bg-brand px-4 text-[13px] font-medium text-ink transition-colors hover:bg-fg">Выполнить план</button><span className="text-[13px] text-faint">или напиши ниже, что поменять</span></div>
      </div>}
      <div className="flex flex-col gap-0.5">
        {session.steps.slice(0, pb.waiting ? 0 : pb.i + (pb.done ? 0 : 1)).map((s, n) => (
          <Step key={n} s={s} session={session} live={n === pb.i && pb.running} onOpen={onOpen} />
        ))}
      </div>
      {pb.stopped && !pb.done && !pb.waiting && <p className="mt-3 text-[13px] text-faint">Остановлено. <button onClick={pb.resume} className="text-fg underline underline-offset-4">Продолжить</button></p>}
    </div>
  )
}

const token = /(\/\/ .*$|# .*$|"""[^"]*"""|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:def|if|elif|else|for|while|in|not|and|or|is|None|True|False|raise|return|with|as|try|except|import|from|class|async|await|const|let|var|function|export|default|new|null|true|false|throw|catch)\b|@[\w.]+)/g
function Code({ s }) {
  return s.split(token).map((p, i) => {
    if (i % 2 === 0) return p
    const c = p[0] === '"' || p[0] === "'" ? 'text-str' : p[0] === '#' || p[0] === '/' ? 'text-faint' : p[0] === '@' ? 'text-soft' : 'text-kw'
    return <span key={i} className={c}>{p}</span>
  })
}

export function Diff({ file }) {
  return (
    <section className="animate-rise">
      <header className="sticky top-0 flex items-center gap-3 border-b border-line bg-panel px-4 py-2.5 font-mono text-[13px]">
        <span className="truncate">{file.path}</span><span className="ml-auto text-xs tabular-nums"><Count f={file} /></span>
      </header>
      <div className="overflow-x-auto py-2">
        <pre className="w-max min-w-full font-mono text-[12.5px] leading-[1.75]">
          {file.lines.map((l, i) => l.k === '@' ? <div key={i} className="my-1 h-px bg-line" /> : (
            <div key={i} className={`flex pr-4 ${l.k === '+' ? 'bg-add/10' : l.k === '-' ? 'bg-del/10' : ''}`}>
              <span className="w-10 shrink-0 text-right text-faint select-none">{l.o}</span>
              <span className="w-9 shrink-0 text-right text-faint select-none">{l.n}</span>
              <span className={`w-8 shrink-0 text-center select-none ${l.k === '+' ? 'text-add' : 'text-del'}`}>{l.k}</span>
              <code><Code s={l.s} /></code>
            </div>
          ))}
        </pre>
      </div>
      {(file.note || file.cut > 0) && <p className="px-4 pb-3 text-[13px] text-faint">{file.note} {file.cut > 0 && `Показана не вся правка, ещё строк: ${file.cut}`}</p>}
    </section>
  )
}

export function Panel({ session, pb, tab, setTab }) {
  const folded = useFolded()
  const past = session.steps.slice(0, pb.i)
  const files = past.filter((s) => s.t === 'edit').map((s) => session.files[s.file]).reverse()
  const runs = past.filter((s) => s.t === 'run')
  const live = pb.running && session.steps[pb.i]?.t === 'run' ? session.steps[pb.i] : null
  const Tab = ({ id, children, n }) => (
    <button role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={`-mb-px h-full border-b px-1 transition-colors ${tab === id ? 'border-fg text-fg' : 'border-transparent text-faint hover:text-soft'}`}>
      {children}{n > 0 && <span className="ml-1.5 text-faint tabular-nums">{n}</span>}
    </button>
  )
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-panel">
      <div role="tablist" className="flex h-11 shrink-0 gap-4 border-b border-line px-4 text-[13px]">
        <Tab id="diff" n={files.length}>Изменения</Tab><Tab id="term" n={runs.length}>Терминал</Tab>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'diff' && (files.length ? files.map((f) => <Diff key={f.path} file={f} />)
          : <p className="p-4 text-[13px] text-faint">Правки появятся здесь.</p>)}
        {tab === 'term' && <div className="p-4 font-mono text-[12.5px] leading-[1.75]">
          {!runs.length && !live && <p className="font-sans text-[13px] text-faint">Команд пока не было.</p>}
          {runs.map((r, i) => <div key={i} className="mb-4"><p><span className="text-faint">$ </span>{r.cmd}</p>
            {r.out.map((o, k) => <p key={k} className={`break-all ${k === r.out.length - 1 && r.meta !== 'без ошибок' ? (r.bad ? 'text-del' : 'text-add') : 'text-soft'}`}>{o}</p>)}</div>)}
          {live && <p><span className="text-faint">$ </span>{live.cmd} <i className="inline-block h-[1em] w-[.5em] translate-y-[.15em] animate-pulse bg-fg" /></p>}
        </div>}
      </div>
      <div className="shrink-0 border-t border-line transition-[height] duration-700 ease-[cubic-bezier(.16,1,.3,1)]" style={{ height: folded ? 45 : files.length || tab === 'term' ? '42%' : '60%' }}>
        <Worker {...actOf(pb, session)} className="h-full" />
      </div>
    </div>
  )
}

export function Status({ pb }) {
  const [c, t] = pb.waiting ? ['text-brand', 'Ждёт одобрения'] : pb.running ? ['text-brand', 'Работает'] : pb.done ? ['text-add', 'Готово'] : ['text-faint', 'Остановлен']
  return <span role="status" className="flex items-center gap-1.5 text-[13px] text-soft">
    {pb.running ? <Loader2 size={14} className={`animate-spin ${c}`} /> : pb.done ? <Check size={14} className={c} /> : pb.waiting ? <ListChecks size={14} className={c} /> : <X size={14} className={c} />}{t}</span>
}

// Заготовки: команда подставляет текст, его можно поправить перед отправкой.
const templates = [
  { name: 'review', hint: 'Проверить сделанное', text: 'Проверь свои изменения: ошибки, лишний код и что осталось непроверенным. Найденное исправь.' },
  { name: 'test', hint: 'Прогнать тесты', text: 'Запусти тесты проекта и почини упавшие.' },
  { name: 'explain', hint: 'Объяснить проект', text: 'Изучи проект и коротко объясни, как он устроен и как его запускать.' },
]
let key = 0
const touch = matchMedia('(pointer: coarse)').matches

export function Composer({ onSend, onStop, running, placeholder, rows = 2, label = 'Отправить', example, onType, fill, focus, plain, attach, commands, below, onModel }) {
  const [v, setV] = useState('')
  const [mode, setMode] = useState(getPrefs().mode)
  const models = useModels()
  const model = modelOf(models)
  const free = useFree()
  const area = useRef(null)
  useEffect(() => { if (fill) { setV(fill.text); area.current.focus() } }, [fill])
  const [files, setFiles] = useState([])
  const [pick, setPick] = useState(0), [over, setOver] = useState(false)
  const chooser = useRef(null), sending = useRef(false)
  const add = (list) => {
    if (!attach) return
    for (const file of [...list].slice(0, Math.max(0, 10 - files.length))) {
      const k = ++key, set = (v) => setFiles((all) => all.map((f) => (f.k === k ? { ...f, ...v } : f)))
      setFiles((all) => [...all, { k, name: file.name }])
      upload(file).then((d) => set({ id: d.id, name: d.name }), (e) => set({ error: e.message }))
    }
  }
  const put = (text) => { setV(text); onType?.(text); setPick(0); area.current.focus() }
  const typed = /^\/([a-z]*)$/i.exec(v)
  const all = commands ? [...commands, ...(plain ? [] : [{ name: 'plan', hint: 'Сначала план, потом код', run: () => setMode('План') }, { name: 'code', hint: 'Сразу делать', run: () => setMode('Код') }]), ...templates] : []
  const found = typed ? all.filter((c) => c.name.startsWith(typed[1].toLowerCase())) : []
  const use = (c) => { if (c.run) { put(''); c.run() } else put(c.text) }
  const loading = files.some((f) => !f.id && !f.error), ready = files.filter((f) => f.id)
  const send = () => {
    if (found.length) return use(found[Math.min(pick, found.length - 1)])
    const t = v.trim() || (ready.length ? '' : example)
    if ((!t && !ready.length) || loading || sending.current) return
    sending.current = true; setV('')
    Promise.resolve(onSend(t || '', mode, free && model ? FREE : model, ready.map((f) => f.id))).then((ok) => {
      sending.current = false
      if (ok) setFiles((now) => now.filter((f) => !ready.some((r) => r.k === f.k)))
      else if (plain) setV((now) => now || t || '')
    })
  }
  const keys = (e) => {
    if (found.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return setPick((n) => (n + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length) }
      if (e.key === 'Tab') { e.preventDefault(); return send() }
      if (e.key === 'Escape') { e.preventDefault(); return put('') }
    }
    // На телефоне Enter переносит строку, отправляет кнопка.
    if (e.key === 'Enter' && !touch && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); send() }} className={`relative border bg-panel transition-colors focus-within:border-faint ${over ? 'border-brand' : 'border-line'}`}
      onDragOver={(e) => { if (attach && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}
      onDrop={(e) => { if (attach && e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files) } }}>
      {found.length > 0 && <ul role="listbox" aria-label="Команды" className={`absolute left-0 z-20 w-full max-w-md overflow-y-auto border border-line bg-panel py-1 ${below ? 'top-full mt-1 max-h-48' : 'bottom-full mb-1 max-h-64'}`}>
        {found.map((c, i) => <li key={c.name} role="option" aria-selected={i === pick}><button type="button" onClick={() => use(c)} onPointerEnter={() => setPick(i)} ref={i === pick ? (el) => el?.scrollIntoView({ block: 'nearest' }) : null}
          className={`flex w-full items-baseline gap-3 px-3 py-2 text-left text-[13px] max-md:py-3 max-md:text-[14px] ${i === pick ? 'bg-raise' : ''}`}><code className="w-24 shrink-0 font-mono text-fg">/{c.name}</code><span className="truncate text-faint">{c.hint}</span></button></li>)}
      </ul>}
      {files.length > 0 && <ul className="flex flex-wrap gap-2 px-3 pt-3">
        {files.map((f) => <li key={f.k} title={f.error || f.name} className={`flex max-w-full items-center gap-2 bg-raise py-1.5 pr-1.5 pl-2.5 text-[13px] ${f.error ? 'text-del' : 'text-soft'}`}>
          {!f.id && !f.error ? <Loader2 size={13} className="shrink-0 animate-spin text-brand" /> : <FileText size={13} className="shrink-0" />}
          <span className="truncate">{f.name}{f.error && `: ${f.error}`}</span>
          <button type="button" aria-label={`Убрать ${f.name}`} onClick={() => setFiles((all) => all.filter((x) => x.k !== f.k))} className="grid size-5 shrink-0 place-items-center text-faint hover:text-fg"><X size={13} /></button></li>)}
      </ul>}
      <textarea ref={area} autoFocus={focus && !touch} value={v} rows={rows} aria-label={placeholder} placeholder={placeholder} onChange={(e) => { setV(e.target.value); setPick(0); onType?.(e.target.value) }}
        onPaste={(e) => { if (attach && e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files) } }}
        onKeyDown={keys}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed placeholder:text-faint max-md:max-h-44 max-md:min-h-12 max-md:field-sizing-content" />
      <div className="flex items-center gap-2 p-2 max-md:gap-1 max-md:p-1.5">
        {attach && <>
          <input ref={chooser} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          <button type="button" aria-label="Прикрепить файлы" title="Прикрепить файлы (до 25 МБ)" onClick={() => chooser.current.click()} className="grid size-8 shrink-0 place-items-center text-faint hover:bg-raise hover:text-fg max-md:size-10 max-md:text-soft"><Paperclip size={17} /></button>
        </>}
        {commands && <button type="button" aria-label="Команды" title="Команды" onClick={() => put(v.startsWith('/') ? '' : '/')} className={`grid size-8 shrink-0 place-items-center text-faint hover:bg-raise hover:text-fg max-md:size-10 max-md:text-soft ${plain ? '' : 'max-sm:hidden'}`}><Slash size={15} /></button>}
        {!plain && <div className="flex bg-raise p-0.5 text-[13px]">
          {['Код', 'План'].map((m) => <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}
            className={`px-2.5 py-1 transition-colors max-md:h-9 ${mode === m ? 'bg-line text-fg' : 'text-faint hover:text-soft'}`}>{m}</button>)}
        </div>}
        {(!plain || onModel) && <span className="relative min-w-0">
          {free && <Sparks className="-inset-x-5 -top-14 -bottom-4 h-[calc(100%+4.5rem)] w-[calc(100%+2.5rem)]" />}
          <Select label="Модель" value={model} options={menu(models)} onChange={() => {}} free={{ on: free, set: onModel ? (v) => onModel(v ? FREE : model) : setFree, off: !/deepseek/i.test(model) }} className={`relative h-8 max-w-full px-2 text-[13px] max-md:h-10 hover:bg-raise ${free ? 'text-brand' : 'text-soft hover:text-fg'}`} />
        </span>}
        {running && onStop && <button type="button" onClick={onStop} className="flex h-8 shrink-0 items-center gap-2 bg-raise px-3 text-[13px] hover:bg-line max-md:ml-auto max-md:size-10 max-md:justify-center max-md:px-0"><Square size={12} fill="currentColor" /><span className="max-md:sr-only">Стоп</span></button>}
        <button className={`flex h-8 shrink-0 items-center gap-1.5 bg-fg px-3 text-[13px] font-medium text-ink transition-colors hover:bg-brand max-md:h-10 ${running && onStop ? 'md:ml-auto' : 'ml-auto'} ${attach ? 'max-md:w-10 max-md:justify-center max-md:px-0' : ''}`}><span className={attach ? 'max-md:sr-only' : ''}>{label}</span><ArrowUp size={attach && touch ? 18 : 14} className={attach ? '' : 'max-sm:hidden'} /></button>
      </div>
    </form>
  )
}
