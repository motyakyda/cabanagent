import { useEffect, useState } from 'react'
import { api, useMe } from './api'

const quiet = 'h-9 shrink-0 px-3 text-[13px] text-soft hover:bg-raise hover:text-fg disabled:opacity-50'

export default function Profiles() {
  const me = useMe()
  const [d, setD] = useState(null), [name, setName] = useState(''), [sure, setSure] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (f) => { setBusy(true); setErr(''); try { setD(await f()); setSure('') } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  useEffect(() => { if (me.boss) run(() => api('/browser')) }, [])
  if (!me.boss) return <p className="mb-12 text-[14px] text-soft">Профилями браузера команды управляет её владелец.</p>

  return <section className="mb-12">
    <h2 className="mb-1 text-[17px] font-medium">Профили браузера</h2>
    <p className="mb-4 max-w-[60ch] text-[13px] leading-relaxed text-soft">В профиле живут куки и входы на сайтах. Выбранный профиль открывается в новых чатах. Всё, во что в нём вошли, доступно агенту.</p>
    <ul className="border-t border-line">
      {d?.profiles.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1"><input type="radio" name="profile" checked={d.active === p.id} disabled={busy} onChange={() => run(() => api(`/browser/${p.id}`, undefined, 'PUT'))} className="size-4 shrink-0 accent-[var(--color-brand)]" /><span className="truncate text-[14px]">{p.name}</span></label>
        {sure.endsWith(p.id)
          ? <><span className="text-[13px] text-faint">{sure.startsWith('keep') ? 'Входы на сайтах пропадут.' : 'Профиль удалится.'}</span><button disabled={busy} onClick={() => run(() => api(`/browser/${p.id}${sure.startsWith('keep') ? '?keep=true' : ''}`, undefined, 'DELETE'))} className="h-9 px-3 text-[13px] text-del hover:bg-raise">Да</button><button onClick={() => setSure('')} className={quiet}>Нет</button></>
          : <><button onClick={() => setSure(`keep:${p.id}`)} className={quiet}>Очистить</button>{d.profiles.length > 1 && <button onClick={() => setSure(`drop:${p.id}`)} className={quiet}>Удалить</button>}</>}
      </li>)}
    </ul>
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(async () => { const r = await api('/browser', { name: name.trim() }); setName(''); return r }) }} className="mt-4 flex flex-wrap gap-2">
      <input aria-label="Название профиля" maxLength={40} placeholder="Новый профиль, например «Работа»" value={name} onChange={(e) => setName(e.target.value)} className="h-11 min-w-0 flex-1 basis-60 border border-line bg-panel px-3.5 text-[14px] outline-none placeholder:text-faint focus:border-brand" />
      <button disabled={busy || !name.trim()} className="h-11 bg-brand px-5 text-[14px] font-medium text-ink enabled:hover:bg-fg disabled:opacity-50">Создать</button>
    </form>
    {err && <p role="alert" className="mt-3 text-[13px] text-del">{err}</p>}
  </section>
}
