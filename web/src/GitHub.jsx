import { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, Trash2 } from 'lucide-react'
import { api, setMe, useMe, useRepos } from './api'
import Select from './Select'

const primary = 'h-11 w-fit bg-brand px-5 text-[14px] font-medium text-ink transition-colors enabled:hover:bg-fg disabled:opacity-50'
const quiet = 'h-9 shrink-0 px-3 text-[13px] text-soft hover:bg-raise hover:text-fg disabled:opacity-50'

export default function GitHub({ field, onChange }) {
  const me = useMe(), all = useRepos()
  const [login, setLogin] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [name, setName] = useState(''), [sure, setSure] = useState('')
  const run = async (what, f) => { setBusy(what); setErr(''); try { await f() } catch (e) { setErr(e.message) } finally { setBusy('') } }

  // Пока человек вводит код на github.com, спрашиваем сервер, вошёл ли он.
  useEffect(() => {
    if (!login) return
    const t = setInterval(async () => {
      try {
        const r = await api('/github/login')
        if (r.state === 'done') { setLogin(null); onChange(r.me) }
        else if (r.state !== 'waiting') { setLogin(null); setErr(r.error || 'Вход прервался. Начни заново.') }
      } catch { /* сеть моргнула: спросим ещё раз */ }
    }, 3000)
    return () => clearInterval(t)
  }, [login])

  const start = () => run('login', async () => setLogin(await api('/github/login', {})))
  const add = (repo) => repo && run('add', async () => { setMe(await api('/repos/mine', { repo })); setName('') })
  const drop = (repo) => run(repo, async () => { setMe(await api(`/repos/mine/${repo}`, undefined, 'DELETE')); setSure('') })
  const rest = all.filter((r) => !me.repos.includes(r.name))

  return <div className="space-y-3">
    {me.github && <div className="flex items-center gap-3 border border-line bg-panel py-2 pr-2 pl-3.5"><Check size={16} className="shrink-0 text-add" /><span className="min-w-0 flex-1 text-[15px]">Подключён как {me.github}</span>
      {me.boss && <button disabled={!!busy} onClick={() => run('out', async () => onChange(await api('/github', { value: '' }, 'PUT')))} className={quiet}>{busy === 'out' ? 'Выхожу' : 'Выйти'}</button>}</div>}
    {!me.boss && <p className="text-[13px] text-faint">{me.github ? 'Подключил владелец команды, пользуются все.' : 'Пока не подключено. Это делает владелец команды.'}</p>}

    {me.boss && !me.github && !login && <button onClick={start} disabled={!!busy} className={primary}>{busy === 'login' ? 'Включаю песочницу' : 'Войти через GitHub'}</button>}
    {login && <div className="space-y-3 border border-line bg-panel p-4">
      <p className="text-[13px] text-soft">Открой GitHub и введи этот код:</p>
      <button onClick={() => navigator.clipboard?.writeText(login.code)} title="Скопировать" className="font-mono text-2xl tracking-widest text-brand">{login.code}</button>
      <a href={login.url} target="_blank" rel="noreferrer noopener" className={`${primary} flex items-center gap-2`}>Открыть GitHub<ExternalLink size={14} /></a>
      <p className="flex items-center gap-2 text-[13px] text-faint"><Loader2 size={13} className="animate-spin" />Жду подтверждения, код действует 15 минут.</p>
    </div>}

    {me.boss && me.github && <>
      <p className="pt-2 text-[14px]">Репозитории в песочнице</p>
      {me.repos.map((r) => <div key={r} className="flex flex-wrap items-center gap-2 border border-line bg-panel py-2 pr-2 pl-3.5"><span className="min-w-0 flex-1 truncate font-mono text-[13px]">{r}</span>
        {sure === r
          ? <><span className="text-[13px] text-faint">Неотправленные правки пропадут.</span><button disabled={!!busy} onClick={() => drop(r)} className="h-9 px-3 text-[13px] text-del hover:bg-raise">{busy === r ? 'Удаляю' : 'Удалить'}</button><button onClick={() => setSure('')} className={quiet}>Оставить</button></>
          : <button onClick={() => setSure(r)} aria-label={`Удалить ${r}`} className={quiet}><Trash2 size={14} /></button>}</div>)}
      {!me.repos.length && <p className="text-[13px] text-faint">Пока пусто. Добавленные репозитории остаются в песочнице и доступны агенту в любом чате.</p>}
      {rest.length > 0 && <Select label="Выбрать репозиторий" value="" onChange={add} className={`${field} h-11 w-full px-3.5`} options={[{ value: '', label: busy === 'add' ? 'Скачиваю' : 'Выбрать из моих' }, ...rest.map((r) => ({ value: r.name, label: r.name, note: r.private ? 'закрытый' : undefined }))]} />}
      <form onSubmit={(e) => { e.preventDefault(); add(name.trim()) }} className="flex flex-wrap gap-2">
        <input aria-label="Репозиторий" spellCheck={false} placeholder="владелец/название" value={name} onChange={(e) => { setName(e.target.value); setErr('') }} className={`${field} h-11 min-w-0 flex-1 px-3.5 font-mono placeholder:text-faint`} />
        <button disabled={!!busy || !name.trim()} className={primary}>{busy === 'add' ? 'Скачиваю' : 'Добавить'}</button>
      </form>
    </>}
    {err && <p role="alert" className="text-[13px] text-del">{err}</p>}
  </div>
}
