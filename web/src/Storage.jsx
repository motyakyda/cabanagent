import { useEffect, useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { api, loadTasks, useMe } from './api'

const field = 'h-11 min-w-0 flex-1 basis-60 border border-line bg-panel px-3.5 font-mono text-[13px] outline-none placeholder:text-faint focus:border-brand'
const primary = 'h-11 w-fit bg-brand px-5 text-[14px] font-medium text-ink transition-colors enabled:hover:bg-fg disabled:opacity-50'
const quiet = 'h-11 shrink-0 border border-line px-4 text-[14px] transition-colors enabled:hover:bg-raise disabled:text-faint'
const kinds = { chat: 'файлы чата', repo: 'репозиторий', cache: 'можно удалять смело' }
const size = (b) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(2)} ГБ` : b >= 2 ** 20 ? `${Math.round(b / 2 ** 20)} МБ` : `${Math.round(b / 1024)} КБ`)

export default function Storage() {
  const me = useMe()
  const [d, setD] = useState(null), [picked, setPicked] = useState([]), [sure, setSure] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const [login, setLogin] = useState(null), [app, setApp] = useState({ id: '', secret: '' }), [setup, setSetup] = useState(false)
  const load = () => api('/storage').then((r) => { setD(r); setPicked((p) => p.filter((k) => r.items.some((i) => i.key === k))) }, (e) => setErr(e.message))
  const run = async (what, f) => { setBusy(what); setErr(''); try { await f() } catch (e) { setErr(e.message) } finally { setBusy('') } }
  useEffect(() => { if (me.boss) load() }, [])
  const moving = d?.job?.state === 'running'
  useEffect(() => {
    if (!moving) return
    const t = setInterval(load, 4000)
    return () => clearInterval(t)
  }, [moving])
  useEffect(() => {
    if (!login) return
    const t = setInterval(async () => {
      try {
        const r = await api('/drive/login')
        if (r.state === 'waiting') return
        setLogin(null)
        if (r.state === 'done') load(); else setErr(r.error || 'Вход прервался. Начни заново.')
      } catch { /* спросим ещё раз */ }
    }, 4000)
    return () => clearInterval(t)
  }, [login])

  if (!me.boss) return <p className="mb-12 text-[14px] text-soft">Хранилищем команды управляет её владелец.</p>
  const files = d?.items.filter((i) => i.kind !== 'cache' && i.size > 0).map((i) => i.key) || []
  const clean = (keys, drive) => run(drive ? 'drive' : 'clean', async () => { await api('/storage/clean', { keys, drive }); setSure(null); setPicked([]); await load(); loadTasks() })
  const part = d ? Math.min(1, d.used / d.total) : 0

  return <section className="mb-12">
    <h2 className="mb-3 text-[17px] font-medium">Хранилище</h2>
    {!d && !err && <p className="flex items-center gap-2 text-[14px] text-soft"><Loader2 size={14} className="animate-spin" />Считаю, что занимает место</p>}
    {d && <>
      <p className="mb-2 text-[14px]">Занято {size(d.used)} из 1,5 ГБ<span className="text-faint">, история чатов {size(d.history)}</span></p>
      <div role="progressbar" aria-label="Занятое место" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100} className="h-2 bg-panel"><div className={`h-full ${part > 0.85 ? 'bg-del' : 'bg-brand'}`} style={{ width: `${part * 100}%` }} /></div>

      <ul className="mt-5">
        {d.items.map((i) => <li key={i.key} className="border-b border-line"><label className="flex cursor-pointer items-center gap-3 py-3">
          <input type="checkbox" checked={picked.includes(i.key)} onChange={() => { setSure(null); setPicked(picked.includes(i.key) ? picked.filter((k) => k !== i.key) : [...picked, i.key]) }} className="size-4 shrink-0 accent-[var(--color-brand)]" />
          <span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{i.name}</span><span className="block text-xs text-faint">{kinds[i.kind]}</span></span>
          <span className="shrink-0 font-mono text-[13px] text-soft">{size(i.size)}</span>
        </label></li>)}
      </ul>

      {moving ? <p className="mt-4 flex items-center gap-2 text-[14px] text-soft"><Loader2 size={14} className="animate-spin text-brand" />Переношу в Google Drive: {d.job.file}</p>
        : sure ? <div className="mt-4 space-y-3">
          <p className="max-w-[60ch] text-[13px] text-soft">{sure.drive ? 'Файлы уйдут архивом в Google Drive и удалятся из песочницы только после проверки. Переписка в чатах останется.' : 'Выбранное удалится навсегда. Переписка в чатах останется.'}</p>
          <div className="flex flex-wrap gap-2"><button disabled={!!busy} onClick={() => clean(sure.keys, sure.drive)} className={sure.drive ? primary : 'h-11 bg-del px-5 text-[14px] font-medium text-ink disabled:opacity-50'}>{busy ? 'Выполняю' : sure.drive ? 'Да, перенести' : 'Да, удалить'}</button><button onClick={() => setSure(null)} className={quiet}>Отмена</button></div>
        </div>
          : <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={!picked.length} onClick={() => setSure({ keys: picked, drive: false })} className={quiet}>Удалить выбранное</button>
            <button disabled={!d.drive.connected || !picked.some((k) => k !== 'cache')} onClick={() => setSure({ keys: picked, drive: true })} className={quiet}>Выбранное в Drive</button>
            <button disabled={!d.drive.connected || !files.length} onClick={() => setSure({ keys: files, drive: true })} className={primary}>Переместить всё в Drive</button>
          </div>}
      {d.job?.state === 'done' && <p className="mt-3 text-[13px] text-add">Перенесено в Google Drive: {d.job.file}</p>}
      {d.job?.state === 'failed' && <p role="alert" className="mt-3 text-[13px] text-del">{d.job.error}</p>}

      <h3 className="mt-10 mb-2 text-[15px] font-medium">Google Drive</h3>
      {d.drive.connected ? <p className="flex flex-wrap items-center gap-3 text-[14px]">Подключён<button disabled={!!busy || moving} onClick={() => run('out', async () => { await api('/drive', undefined, 'DELETE'); await load() })} className={quiet}>Отключить</button></p>
        : login ? <div className="space-y-3 border border-line bg-panel p-4">
          <p className="text-[13px] text-soft">Открой Google и введи этот код:</p>
          <p className="font-mono text-2xl tracking-widest text-brand select-all">{login.code}</p>
          <a href={login.url} target="_blank" rel="noreferrer noopener" className={`${primary} flex items-center gap-2`}>Открыть Google<ExternalLink size={14} /></a>
        </div>
          : d.drive.ready ? <button disabled={!!busy} onClick={() => run('login', async () => setLogin(await api('/drive/login', {})))} className={primary}>Подключить Google Drive</button>
            : <p className="text-[13px] text-faint">{me.admin ? 'Сначала один раз впиши ниже ключи приложения Google.' : 'Пока не настроено хозяином сайта.'}</p>}
      <p className="mt-2 max-w-[60ch] text-[13px] text-faint">Caban видит в Drive только те файлы, которые сам туда положил.</p>

      {me.admin && (setup || !d.drive.ready ? <form onSubmit={(e) => { e.preventDefault(); run('app', async () => { await api('/drive/app', app, 'PUT'); setApp({ id: '', secret: '' }); setSetup(false); await load() }) }} className="mt-5 space-y-3">
        <p className="max-w-[60ch] text-[13px] leading-relaxed text-soft">В Google Cloud Console: включи Google Drive API, на экране согласия опубликуй приложение (In production), затем создай OAuth client ID типа «TVs and Limited Input devices» и вставь сюда его данные.</p>
        <div className="flex flex-wrap gap-2"><input aria-label="Client ID" placeholder="Client ID" autoComplete="off" spellCheck={false} value={app.id} onChange={(e) => setApp({ ...app, id: e.target.value })} className={field} />
          <input type="password" aria-label="Client secret" placeholder="Client secret" autoComplete="off" value={app.secret} onChange={(e) => setApp({ ...app, secret: e.target.value })} className={field} />
          <button disabled={!!busy || !app.id.trim() || !app.secret.trim()} className={primary}>Сохранить</button></div>
        <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer noopener" className="block w-fit text-[13px] text-soft underline underline-offset-4 hover:text-fg">Открыть Google Cloud Console</a>
      </form> : <button onClick={() => setSetup(true)} className="mt-4 text-[13px] text-soft underline underline-offset-4">Сменить ключи приложения Google</button>)}
    </>}
    {err && <p role="alert" className="mt-3 text-[13px] text-del">{err}</p>}
  </section>
}
