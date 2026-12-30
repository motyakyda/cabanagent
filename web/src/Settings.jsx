import { useEffect, useState } from 'react'
import { ArrowLeft, Bell, Bot, Check, ChevronRight, Globe, HardDrive, Shield, SlidersHorizontal, Ticket, User, Users, UsersRound } from 'lucide-react'
import Logo, { Face } from './Logo'
import Select from './Select'
import { api, enter, go, menu, modelOf, refresh, setMe, setModels, useMe, useModels, loadTasks, useTasks } from './api'
import { defaults, pets, setPrefs, setTheme, themes, usePrefs } from './prefs'
import { setFolded, useFolded } from './Worker'
import GitHub from './GitHub'
import Storage from './Storage'
import Profiles from './Profiles'

const field = 'border border-line bg-panel text-[15px] outline-none transition-colors hover:border-faint focus:border-brand'
const btn = 'h-10 shrink-0 border border-line px-4 text-[14px] transition-colors enabled:hover:bg-raise disabled:text-faint'

const Group = ({ title, children }) => <section className="mb-12"><h2 className="mb-1 text-[17px] font-medium">{title}</h2>{children}</section>

// Строка настройки: слева название и пояснение, справа управление.
const Row = ({ name, hint, wide, children }) => (
  <div className={`flex gap-x-8 gap-y-3 border-b border-line py-4 ${wide ? 'flex-col' : 'items-center justify-between max-sm:flex-wrap max-sm:has-[>[role=switch]]:flex-nowrap'}`}>
    <div className="min-w-0"><p className="text-[15px]">{name}</p>
      {hint && <p className="mt-0.5 max-w-[54ch] text-[13px] leading-relaxed text-soft">{hint}</p>}</div>
    {children}
  </div>
)

const Switch = ({ on, label, ...p }) => (
  <button role="switch" aria-checked={on} aria-label={label} {...p} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? 'bg-brand' : 'bg-line'}`}>
    <span className={`absolute top-1 left-1 size-4 rounded-full transition-transform duration-200 ${on ? 'translate-x-5 bg-ink' : 'bg-soft'}`} />
  </button>
)

const Pick = ({ label, value, items, onPick }) => (
  <div role="group" aria-label={label} className="flex shrink-0 border border-line bg-panel p-1 max-sm:w-full">
    {items.map(([id, text, icon]) => <button key={id} aria-pressed={value === id} onClick={() => onPick(id)} className={`flex h-9 items-center gap-2 px-3.5 text-[14px] whitespace-nowrap transition-colors max-sm:h-11 max-sm:flex-1 max-sm:justify-center max-sm:px-1 ${value === id ? 'bg-raise text-fg' : 'text-soft hover:text-fg'}`}>{icon}{text}</button>)}
  </div>
)

function General() {
  const p = usePrefs(), folded = useFolded()
  return <>
    <Group title="Профиль">
      <Row name="Имя"><input aria-label="Имя" name="name" autoComplete="name" maxLength={40} value={p.name} onChange={(e) => setPrefs({ name: e.target.value })} className={`${field} h-11 w-full px-3.5 sm:w-72`} /></Row>
      <Row name="Как к тебе обращаться" hint="Так он поздоровается на странице новой задачи."><input aria-label="Как к тебе обращаться" name="nick" autoComplete="nickname" maxLength={10} placeholder={p.name.trim().split(' ')[0].slice(0, 10)} value={p.nick} onChange={(e) => setPrefs({ nick: e.target.value })} className={`${field} h-11 w-full px-3.5 placeholder:text-faint sm:w-72`} /></Row>
      <Row wide name="Личные пожелания" hint="Кабан учитывает их в каждой новой задаче."><textarea aria-label="Личные пожелания" rows={4} maxLength={2000} placeholder="Например: пиши коротко, сначала тест, потом исправление" value={p.wishes} onChange={(e) => setPrefs({ wishes: e.target.value })} className={`${field} w-full resize-y px-3.5 py-3 leading-relaxed placeholder:text-faint`} /></Row>
    </Group>
    <Group title="Внешний вид">
      <Row wide name="Тема">
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {themes.map(([id, name]) => <button key={id} aria-pressed={p.theme === id} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTheme(id, e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2) }} className="group text-left">
            <span data-theme={id} aria-hidden="true" className={`relative block bg-ink p-3 outline-2 outline-offset-2 transition-[outline-color] ${p.theme === id ? 'outline-[var(--mark)]' : 'outline-transparent group-hover:outline-[var(--edge)]'}`}>
              <span className="block h-1.5 w-3/4 bg-fg" /><span className="mt-1.5 block h-1.5 w-1/2 bg-faint" /><span className="mt-1.5 block h-1.5 w-2/3 bg-add" /><span className="mt-4 block h-3 w-1/2 bg-brand" />
            </span>
            <span className={`mt-2.5 block text-[13px] ${p.theme === id ? 'text-fg' : 'text-soft'}`}>{name}</span>
          </button>)}
        </div>
      </Row>
      <Row name="Персонаж" hint="Меняется на всех экранах вместе с логотипом."><Pick label="Персонаж" value={p.pet} onPick={(pet) => setPrefs({ pet })} items={pets.map(([id, name]) => [id, name, <Face key={id} pet={id} size={20} />])} /></Row>
      <Row name="Показывать его во время работы" hint="В рабочем экране он занимает место под правками."><Switch label="Показывать персонажа во время работы" on={!folded} onClick={() => setFolded(!folded)} /></Row>
      <Row name="Костюм хакера" hint="В режиме Aliberated персонаж надевает капюшон и тёмные очки."><Switch label="Костюм хакера" on={p.hacker} onClick={() => setPrefs({ hacker: !p.hacker })} /></Row>
    </Group>
  </>
}

// Ключи уходят на сервер и обратно не возвращаются: видно только хвост.
function Secret({ name, hint, rows, more = true, locked, onAdd, onDrop, place, link }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const act = async (id, f) => { setBusy(id); setErr(''); try { await f(); if (id === 'add') setV('') } catch (e) { setErr(e.message) } finally { setBusy('') } }
  return <Row wide name={name} hint={hint}>
    {rows.map(([id, text, note]) => <div key={id} className="flex items-center gap-3 border border-line bg-panel py-2 pr-2 pl-3.5"><Check size={16} className="shrink-0 text-add" /><span className="min-w-0 flex-1"><span className="block text-[15px]">{text}</span>{note && <span className="block truncate font-mono text-xs text-faint">{note}</span>}</span>
      {!locked && <button disabled={!!busy} onClick={() => act(id, () => onDrop(id))} className="h-9 shrink-0 px-3 text-[13px] text-soft hover:bg-raise hover:text-fg">Отключить</button>}</div>)}
    {locked && <p className="text-[13px] text-faint">{rows.length ? 'Подключил владелец команды, пользуются все.' : 'Пока не подключено. Это делает владелец команды.'}</p>}
    {more && !locked && <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) act('add', () => onAdd(v.trim())) }} className="flex flex-wrap gap-2">
      <input type="password" aria-label={name} autoComplete="off" spellCheck={false} placeholder={rows.length ? 'Ещё один ключ' : place} value={v} onChange={(e) => { setV(e.target.value); setErr('') }} className={`${field} h-11 min-w-0 flex-1 px-3.5 font-mono placeholder:text-faint`} />
      <button disabled={!!busy || !v.trim()} className="h-11 bg-brand px-5 text-[14px] font-medium text-ink transition-colors enabled:hover:bg-fg disabled:opacity-50">{busy === 'add' ? 'Проверяем' : 'Подключить'}</button></form>}
    {err && <p role="alert" className="text-[13px] text-del">{err}</p>}
    {more && !locked && <a href={link[0]} target="_blank" rel="noreferrer noopener" className="w-fit text-[13px] text-soft underline underline-offset-4 hover:text-fg">{link[1]}</a>}
  </Row>
}
const take = ({ models, ...me }) => { setMe(me); setModels(models) }
const hub = (me) => { setMe(me); refresh() }

const asks = { risky: 'Перед опасными командами, по оценке модели.', all: 'Перед каждым действием. Надёжно, но медленно.', never: 'Делает всё сам. Наружу правки всё равно уходят только по твоей кнопке.' }
const limits = { 0: 'Выключен. Сожмёт, только когда память модели почти кончится, примерно на 800 тыс. токенов.', 32000: 'Сжимает часто. Дешевле, но агент быстрее забывает подробности.', 64000: 'Сжимает, когда разговор дорастёт примерно до 64 тыс. токенов.', 100000: 'Сжимает редко. Агент помнит больше, но каждый шаг дороже.' }
function AutoCompact() {
  const me = useMe(), [err, setErr] = useState(''), [open, setOpen] = useState(false), [text, setText] = useState(String(me.compact / 1000).replace('.', ','))
  const items = [[0, 'Выкл'], [32000, '32 тыс.'], [64000, '64 тыс.'], [100000, '100 тыс.']]
  const own = !items.some(([id]) => id === me.compact), form = open || own, size = `${me.compact / 1000} тыс.`.replace('.', ',')
  const set = (limit) => { setErr(''); return api('/compact', { limit }, 'PUT').then((x) => { setMe(x); setOpen(false) }, (e) => setErr(e.message)) }
  const pick = (id) => { setErr(''); if (id !== 'own') return set(id); setText(me.compact ? String(me.compact / 1000).replace('.', ',') : ''); setOpen(true) }
  const save = (e) => {
    e.preventDefault()
    const n = Math.round(parseFloat(text.replace(',', '.')) * 1000)
    if (!(n >= 16000 && n <= 800000)) return setErr('Нужно число от 16 до 800')
    set(n)
  }
  return <Row name="Автокомпакт" hint={<>{limits[me.compact] || `Сжимает, когда разговор дорастёт примерно до ${size} токенов.`} Работает и посреди задачи: агент сожмёт разговор между шагами и продолжит. Текущий размер виден в шапке чата.{err && <span role="alert" className="block text-del">{err}</span>}</>}>
    {me.boss ? <div className="grid justify-items-start gap-2 max-sm:w-full sm:justify-items-end">
      <Pick label="Автокомпакт" value={form ? 'own' : me.compact} onPick={pick} items={[...items, ['own', 'Своё']]} />
      {form && <form onSubmit={save} className="flex items-center gap-2">
        <input autoFocus={open} value={text} onChange={(e) => { setText(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7)); setErr('') }} inputMode="decimal" aria-label="Порог в тысячах токенов" aria-invalid={!!err} placeholder="80" className={`${field} h-10 w-20 px-3 tabular-nums`} />
        <span className="text-[14px] text-soft">тыс. токенов</span><button className={btn}>Сохранить</button>
      </form>}
    </div> : <span className="shrink-0 text-[14px] text-soft">{own ? size : items.find(([id]) => id === me.compact)[1]}</span>}
  </Row>
}
function Agent() {
  const p = usePrefs(), me = useMe(), models = useModels()
  return <>
    <Group title={me.team ? `Подключения команды «${me.team}»` : 'Подключения'}>
      <Secret locked={!me.boss} name="Ключи CabanLabs" place="sk-..." hint="Из них оплачивается работа агента. Ключ открывает модели своей группы: для DeepSeek создай его в группе tkhr. Хранятся на сервере, агенту в песочницу не попадают."
        rows={me.keys.map((k) => [k.id, `Ключ на ${k.tail}, моделей: ${k.models.length}`, k.models.join(', ')])} onAdd={(value) => api('/keys', { value }).then(take)} onDrop={(id) => api(`/keys/${id}`, undefined, 'DELETE').then(take)}
        link={['https://newapi.cabanlabs.com/console/token', 'Создать ключ на newapi.cabanlabs.com']} />
      <Row wide name="GitHub" hint="Вход через gh в песочнице. Агент работает с GitHub от твоего имени и видит этот доступ: давай ему только задачи и репозитории, которым доверяешь.">
        <GitHub field={field} onChange={hub} />
      </Row>
    </Group>
    <Group title="Новые задачи">
      {<Row name="Модель" hint={modelOf(models) ? 'На ней работают все новые задачи.' : 'Подключи выше ключ, у которого есть доступ к DeepSeek.'}><Select label="Модель" value={modelOf(models)} options={menu(models)} onChange={() => {}} className={`${field} h-11 w-full px-3.5 sm:w-64`} /></Row>}
      <Row name="С чего начинать" hint={p.mode === 'Код' ? 'Сразу вносит правки.' : 'Сначала только читает и пишет план. Менять файлы в это время не может.'}><Pick label="С чего начинать" value={p.mode} onPick={(mode) => setPrefs({ mode })} items={[['Код', 'Код'], ['План', 'План']]} /></Row>
      <Row name="Когда спрашивать разрешения" hint={asks[p.ask]}><Pick label="Когда спрашивать разрешения" value={p.ask} onPick={(ask) => setPrefs({ ask })} items={[['risky', 'Опасное'], ['all', 'Всегда'], ['never', 'Никогда']]} /></Row>
    </Group>
    <Group title="Память"><AutoCompact /></Group>
  </>
}

function Notices() {
  const p = usePrefs(), can = 'Notification' in window
  const [no, setNo] = useState(can && Notification.permission === 'denied')
  const on = p.notify && can && Notification.permission === 'granted'
  const flip = async () => {
    if (on) return setPrefs({ notify: false })
    const ok = (await Notification.requestPermission()) === 'granted'
    setNo(!ok); setPrefs({ notify: ok })
  }
  return <Group title="Когда задача готова">
    <Row name="Уведомление в браузере" hint={!can ? 'Этот браузер не умеет показывать уведомления.' : no ? 'Браузер запретил уведомления. Разреши их для этого сайта и попробуй ещё раз.' : 'Придёт, если вкладка не на экране.'}><Switch label="Уведомление в браузере" on={on} disabled={!can} onClick={flip} /></Row>
  </Group>
}

function Privacy() {
  const p = usePrefs()
  const [sure, setSure] = useState(false)
  const save = () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }))
    a.href = url; a.download = 'caban-agent.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const tasks = useTasks(), [all, setAll] = useState(''), [wipeErr, setWipeErr] = useState('')
  useEffect(() => { loadTasks().catch(() => {}) }, [])
  const wipeAll = async () => { setAll('busy'); setWipeErr(''); try { for (const t of tasks) await api(`/tasks/${t.id}`, undefined, 'DELETE') } catch (e) { setWipeErr(e.message) } await loadTasks().catch(() => {}); setAll('') }
  return <Group title="Твои данные">
    <Row name="Где они лежат" hint="Тема, имя и пожелания хранятся в этом браузере. Почта, ключи, задачи и их файлы лежат на сервере, у каждого человека в отдельной песочнице. Если ей не пользоваться 14 дней, сайт предупредит, а ещё через 7 дней удалит её. Текст задач и код уходят модели, которую ты выбрал." />
    <Row name="Скачать настройки" hint="Один файл с тем, что сохранено в браузере. Файлы задач скачиваются из самих задач."><button onClick={save} className={btn}>Скачать</button></Row>
    <Row name="Сбросить настройки" hint="Сотрёт имя, пожелания и тему в этом браузере. Чаты останутся.">
      {sure ? <span className="flex gap-2"><button onClick={() => setSure(false)} className={btn}>Оставить</button><button onClick={() => { setPrefs(defaults); setFolded(false); setSure(false) }} className="h-10 bg-del px-4 text-[14px] font-medium text-ink">Сбросить</button></span> : <button onClick={() => setSure(true)} className={btn}>Сбросить</button>}</Row>
    {tasks?.length > 0 && <Row name="Удалить все чаты" hint={`Чатов сейчас: ${tasks.length}. Вместе с файлами, вернуть нельзя.`}>
      {all === 'sure' ? <span className="flex gap-2"><button onClick={() => setAll('')} className={btn}>Оставить</button><button onClick={wipeAll} className="h-10 bg-del px-4 text-[14px] font-medium text-ink">Удалить все</button></span>
        : <button disabled={all === 'busy'} onClick={() => setAll('sure')} className={btn}>{all === 'busy' ? 'Удаляем' : 'Удалить'}</button>}
      {wipeErr && <p role="alert" className="text-[13px] text-del">{wipeErr}</p>}
    </Row>}
  </Group>
}

function Account() {
  const me = useMe()
  const [bye, setBye] = useState(null)
  const erase = async (e) => { e.preventDefault(); try { await api('/leave', { password: bye }); setMe(null); location.hash = '#/' } catch (x) { setNote(['text-del', x.message]) } }
  const [v, setV] = useState({ old: '', new: '' }), [open, setOpen] = useState(false), [note, setNote] = useState(null)
  const change = async (e) => {
    e.preventDefault()
    if (v.new.length < 8) return setNote(['text-del', 'В новом пароле минимум 8 символов'])
    try { await api('/password', v); setV({ old: '', new: '' }); setOpen(false); setNote(['text-add', 'Пароль изменён, на других устройствах выполнен выход']) } catch (x) { setNote(['text-del', x.message]) }
  }
  const leave = async () => { try { await api('/logout', {}); setMe(null); location.hash = '#/login' } catch (x) { setNote(['text-del', x.message]) } }
  const input = (id, label, auto) => <input type="password" aria-label={label} placeholder={label} autoComplete={auto} value={v[id]} onChange={(e) => { setV({ ...v, [id]: e.target.value }); setNote(null) }} className={`${field} h-11 w-full px-3.5 placeholder:text-faint sm:w-64`} />
  return <Group title="Вход">
    <Row name="Почта"><span className="text-[15px] text-soft">{me.mail}</span></Row>
    <Row wide={open} name="Пароль" hint="После смены придётся заново войти на других устройствах.">
      {open ? <form onSubmit={change} className="flex flex-wrap gap-2">{input('old', 'Старый пароль', 'current-password')}{input('new', 'Новый пароль', 'new-password')}<button className="h-11 bg-brand px-5 text-[14px] font-medium text-ink hover:bg-fg">Сменить</button></form> : <button onClick={() => { setOpen(true); setNote(null) }} className={btn}>Сменить</button>}</Row>
    <Row name="Выйти на этом устройстве"><button onClick={leave} className={btn}>Выйти</button></Row>
    {!me.admin && <Row wide={bye !== null} name="Удалить аккаунт" hint="Вместе с ключами, задачами и всеми файлами. Вернуть их нельзя.">
      {bye === null ? <button onClick={() => { setBye(''); setNote(null) }} className={btn}>Удалить</button> : <form onSubmit={erase} className="flex flex-wrap gap-2"><input type="password" autoFocus aria-label="Пароль" placeholder="Пароль для подтверждения" autoComplete="current-password" value={bye} onChange={(e) => setBye(e.target.value)} className={`${field} h-11 w-full px-3.5 placeholder:text-faint sm:w-64`} /><button className="h-11 bg-del px-5 text-[14px] font-medium text-ink">Удалить навсегда</button><button type="button" onClick={() => setBye(null)} className={`${btn} h-11`}>Оставить</button></form>}</Row>}
    {note && <p role="status" className={`mt-4 text-[14px] ${note[0]}`}>{note[1]}</p>}
  </Group>
}

function Team() {
  const me = useMe()
  const [d, setD] = useState(null), [err, setErr] = useState(''), [name, setName] = useState(''), [sure, setSure] = useState(''), [copied, setCopied] = useState(false)
  const run = (f) => { setErr(''); setSure(''); return f().catch((e) => setErr(e.message)) }
  useEffect(() => { setD(null); if (me.team) run(() => api('/team').then(setD)) }, [me.space])
  const act = (what, q = '') => run(() => api(`/team/${what}${q}`, {}).then((r) => (r.people ? setD(r) : enter(r))))
  const link = d?.invite && `${location.origin}/#/team/${d.invite}`
  const copy = () => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => setErr('Не получилось скопировать. Выдели ссылку сам.'))
  const personal = me.teams.length > 0 && <Group title="Мои команды">{me.teams.map((t) => <Row key={t.n} name={t.name}>{t.n === me.space ? <span className="text-[14px] text-faint">сейчас здесь</span> : <button onClick={() => run(() => go(t.n))} className={btn}>Перейти</button>}</Row>)}</Group>
  return <>
    {me.team && <Group title={`Команда «${me.team}»`}>
      {link && <Row wide name="Позвать в команду" hint="Ссылка для тех, у кого есть аккаунт. Новичку вместе с ней дай код из «Приглашений».">
        <div className="flex flex-wrap gap-2"><input readOnly aria-label="Ссылка в команду" value={link} onFocus={(e) => e.target.select()} className={`${field} h-11 min-w-0 flex-1 basis-60 px-3.5 font-mono text-[13px]`} />
          <button onClick={copy} className="h-11 w-36 bg-brand text-[14px] font-medium text-ink hover:bg-fg">{copied ? 'Скопировано' : 'Скопировать'}</button><button onClick={() => act('invite')} className={`${btn} h-11`}>Новая ссылка</button></div></Row>}
      {d?.people.map((x) => <Row key={x.n} name={x.me ? `${x.name}, это ты` : x.name} hint={x.mail}>
        {x.owner ? <span className="text-[14px] text-faint">владелец</span> : d.boss ? <button onClick={() => (sure === x.n ? act('kick', `?member=${x.n}`) : setSure(x.n))} className={sure === x.n ? 'h-10 bg-del px-4 text-[14px] font-medium text-ink' : btn}>{sure === x.n ? 'Точно исключить' : 'Исключить'}</button> : <span className="text-[14px] text-faint">участник</span>}</Row>)}
      {d && <Row name={d.boss ? 'Удалить команду' : 'Выйти из команды'} hint={d.boss ? 'Вместе с её задачами, файлами и ключами. Вернуть их нельзя.' : 'Общие задачи останутся команде.'}>
        {sure === 'end' ? <span className="flex gap-2"><button onClick={() => setSure('')} className={btn}>Остаться</button><button onClick={() => act(d.boss ? 'delete' : 'leave')} className="h-10 bg-del px-4 text-[14px] font-medium text-ink">{d.boss ? 'Удалить' : 'Выйти'}</button></span> : <button onClick={() => setSure('end')} className={btn}>{d.boss ? 'Удалить' : 'Выйти'}</button>}</Row>}
    </Group>}
    {personal}
    <Group title="Новая команда">
      <Row wide name="Название" hint="У команды общие задачи, файлы и ключи. Личные задачи остаются личными.">
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(() => api('/teams', { name: name.trim() }).then((r) => { setName(''); enter(r) })) }} className="flex flex-wrap gap-2"><input aria-label="Название команды" maxLength={40} placeholder="Например, CabanLabs" value={name} onChange={(e) => setName(e.target.value)} className={`${field} h-11 min-w-0 flex-1 basis-60 px-3.5 placeholder:text-faint`} /><button disabled={!name.trim()} className="h-11 bg-brand px-5 text-[14px] font-medium text-ink enabled:hover:bg-fg disabled:opacity-50">Создать</button></form></Row>
    </Group>
    {err && <p role="alert" className="mb-6 text-[14px] text-del">{err}</p>}
  </>
}

function Invites() {
  const [d, setD] = useState([]), [err, setErr] = useState(''), [copied, setCopied] = useState('')
  useEffect(() => { api('/codes').then(setD, (e) => setErr(e.message)) }, [])
  const copy = (what, text) => navigator.clipboard.writeText(text).then(() => { setErr(''); setCopied(what); setTimeout(() => setCopied(''), 1800) }, () => setErr('Не получилось скопировать. Выдели код сам.'))
  const left = d.filter((c) => !c.used).length
  return <Group title="Приглашения">
    <Row name={d.length && !left ? 'Все коды использованы' : `Осталось кодов: ${left}`} hint="Каждый код пускает одного человека. У новичка сразу появятся свои три." />
    {d.map((c) => <Row key={c.code} name={<span className={`font-mono tracking-wide ${c.used ? 'text-faint line-through' : 'select-all'}`}>{c.code}</span>}>
      {c.used ? <span className="text-[14px] text-faint">пришёл: {c.used}</span> : <span className="flex flex-wrap gap-2">
        <button onClick={() => copy(c.code, c.code)} className={btn}>{copied === c.code ? 'Скопировано' : 'Код'}</button>
        <button onClick={() => copy(`${c.code}/`, `${location.origin}/#/join/${c.code}`)} className={btn}>{copied === `${c.code}/` ? 'Скопировано' : 'Ссылка'}</button></span>}
    </Row>)}
    {err && <p role="alert" className="mt-4 text-[14px] text-del">{err}</p>}
  </Group>
}

function People() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [sure, setSure] = useState(0)
  const load = (path, body) => { setErr(''); setSure(0); return api('/people' + path, body).then(setD, (e) => setErr(e.message)) }
  useEffect(() => { load('') }, [])
  return <>
    <Group title="Люди">
      {d?.people.map((x) => <Row key={x.n} name={x.name} hint={`${x.mail} · задач: ${x.tasks}${x.awake ? ' · песочница включена' : ''}`}>
        {x.admin ? <span className="text-[14px] text-faint">хозяин</span> : sure === x.n ? <span className="flex gap-2"><button onClick={() => setSure(0)} className={btn}>Оставить</button><button onClick={() => load(`/${x.n}/delete`, {})} className="h-10 bg-del px-4 text-[14px] font-medium text-ink">Удалить со всеми файлами</button></span>
          : <span className="flex gap-2"><button onClick={() => load(`/${x.n}/${x.blocked ? 'unblock' : 'block'}`, {})} className={btn}>{x.blocked ? 'Открыть доступ' : 'Закрыть доступ'}</button><button onClick={() => setSure(x.n)} className={btn}>Удалить</button></span>}
      </Row>)}
    </Group>
    {err && <p role="alert" className="mb-6 text-[14px] text-del">{err}</p>}
  </>
}

const tabs = [['general', 'Общие', General, SlidersHorizontal, 'Имя, зверь, цвета'], ['agent', 'Агент', Agent, Bot, 'Ключи, GitHub, память'], ['notices', 'Уведомления', Notices, Bell, 'Когда звать'], ['privacy', 'Приватность', Privacy, Shield, 'Что хранится'], ['browser', 'Браузер', Profiles, Globe, 'Профили агента'], ['storage', 'Хранилище', Storage, HardDrive, 'Место и очистка'], ['team', 'Команда', Team, Users, 'Общие задачи'], ['invites', 'Приглашения', Invites, Ticket, 'Позвать друзей'], ['account', 'Аккаунт', Account, User, 'Почта, пароль, выход'], ['people', 'Люди', People, UsersRound, 'Кто пользуется']]

// open приходит из адреса: на телефоне раздел открывается отдельным экраном, и работает кнопка «Назад».
export default function Settings({ open }) {
  const me = useMe(), [tab, setTab] = useState(open || (me && !me.keys.length ? 'agent' : 'general'))
  useEffect(() => { if (open) setTab(open) }, [open])
  const mine = tabs.filter(([id]) => (id === 'people' ? me?.admin : me || !['agent', 'browser', 'storage', 'team', 'invites', 'account'].includes(id)))
  const now = tabs.find((t) => t[0] === tab) || tabs[0], Body = now[2], far = open ? 'max-lg:hidden' : ''
  const choose = (id) => { if (matchMedia('(min-width: 1024px)').matches) setTab(id); else location.hash = `#/settings/${id}` }
  return (
    <div className="min-h-dvh">
      {open && <header className="sticky top-0 z-10 flex h-14 items-center gap-1 border-b border-line bg-ink px-1.5 lg:hidden"><a href="#/settings" aria-label="Все настройки" className="grid size-11 place-items-center text-soft hover:text-fg"><ArrowLeft size={20} /></a><p className="text-[16px] font-medium">{now[1]}</p></header>}
      <header className={`flex h-16 items-center justify-between px-5 max-lg:h-14 lg:px-8 ${far}`}><a href="#/"><Logo /></a><a href={me ? '#/new' : '#/login'} className="flex items-center gap-2 text-[14px] text-soft hover:text-fg max-lg:h-11"><ArrowLeft size={15} />{me ? 'К задачам' : 'Войти'}</a></header>
      <div className={`mx-auto max-w-[1000px] px-5 pt-4 pb-10 lg:pt-10 ${open ? 'max-lg:pt-6' : ''}`}>
        <h1 className={`mb-6 font-mono text-[2.1rem] leading-tight tracking-[-0.045em] max-lg:mb-4 lg:mb-10 ${far}`}>Настройки</h1>
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-14">
          <nav aria-label="Разделы настроек" className={`flex shrink-0 flex-col max-lg:-mx-5 max-lg:border-t max-lg:border-line lg:sticky lg:top-8 lg:w-48 lg:gap-1 lg:self-start ${far}`}>
            {mine.map(([id, t, , Icon, hint]) => <button key={id} aria-current={tab === id} onClick={() => choose(id)} className={`flex h-10 shrink-0 items-center px-3 text-left text-[15px] transition-colors max-lg:h-auto max-lg:min-h-16 max-lg:gap-4 max-lg:border-b max-lg:border-line max-lg:px-5 max-lg:active:bg-panel ${tab === id ? 'lg:bg-raise lg:font-medium' : 'lg:text-soft lg:hover:bg-panel lg:hover:text-fg'}`}>
              <Icon size={19} className="shrink-0 text-faint lg:hidden" /><span className="min-w-0 flex-1">{t}<span className="block text-[13px] text-faint lg:hidden">{hint}</span></span><ChevronRight size={16} className="shrink-0 text-faint lg:hidden" /></button>)}
          </nav>
          <main key={tab} className={`animate-rise min-w-0 flex-1 [--edge:var(--color-line)] [--mark:var(--color-brand)] ${open ? '' : 'max-lg:hidden'}`}>{mine.some(([id]) => id === tab) ? <Body /> : null}<p className="text-[13px] text-faint"><a href="#/rules" className="underline underline-offset-4 hover:text-fg">Правила сервиса</a>. Работает на движке <a href="https://github.com/OpenHands/software-agent-sdk" target="_blank" rel="noreferrer noopener" className="underline underline-offset-4 hover:text-fg">OpenHands</a>, лицензия MIT.</p></main>
        </div>
      </div>
    </div>
  )
}
