import { useEffect, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { api, loadTasks } from './api'

const asks = [['risky', 'Опасное', 'Перед опасными командами, по оценке модели.'], ['all', 'Всегда', 'Перед каждым действием.'], ['never', 'Никогда', 'Делает всё сам.']]

// Настройки одного чата: название, разрешения, удаление.
export default function ChatDialog({ task, current, removing, onClose }) {
  const box = useRef(null)
  const [title, setTitle] = useState(task.title), [ask, setAsk] = useState(task.ask || 'risky')
  const [sure, setSure] = useState(!!removing), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  useEffect(() => { box.current.showModal() }, [])
  const run = async (name, f) => { setBusy(name); setErr(''); try { await f(); await loadTasks().catch(() => {}); onClose() } catch (e) { setErr(e.message); setBusy('') } }
  const save = (e) => { e.preventDefault(); run('save', () => api(`/tasks/${task.id}`, { title, ask }, 'PATCH')) }
  const remove = () => run('remove', async () => { await api(`/tasks/${task.id}`, undefined, 'DELETE'); if (current) location.hash = '#/new' })
  const quiet = 'h-10 max-md:h-12 border border-line px-4 text-[14px] hover:bg-raise'
  return (
    <dialog ref={box} onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()} aria-label="Настройки чата" className="m-auto w-[min(440px,calc(100vw-24px))] border border-line bg-panel p-0 text-fg backdrop:bg-ink/75 max-md:mb-0 max-md:w-full max-md:max-w-none max-md:animate-sheet max-md:border-x-0 max-md:border-b-0 max-md:pb-[env(safe-area-inset-bottom)] md:animate-pop">
      <form onSubmit={save} className="grid gap-5 p-5">
        <div className="flex items-center justify-between"><h2 className="font-mono text-[1.15rem]">Настройки чата</h2><button type="button" onClick={onClose} aria-label="Закрыть" className="-mr-2 grid size-11 place-items-center text-faint hover:bg-raise hover:text-fg"><X size={16} /></button></div>
        <label className="grid gap-1.5 text-[14px] text-soft">Название
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="h-11 w-full border border-line bg-ink px-3.5 text-[15px] text-fg outline-none focus:border-brand" /></label>
        {task.phase !== 'plan' && <fieldset className="grid gap-1.5">
          <legend className="text-[14px] text-soft">Когда спрашивать разрешения</legend>
          <div className="mt-1.5 flex w-fit bg-raise p-0.5 text-[13px] max-md:w-full max-md:text-[14px]">{asks.map(([id, name]) => <button type="button" key={id} aria-pressed={ask === id} onClick={() => setAsk(id)} className={`h-9 px-3 max-md:h-11 max-md:flex-1 ${ask === id ? 'bg-line text-fg' : 'text-faint hover:text-soft'}`}>{name}</button>)}</div>
          <p className="text-[13px] text-faint">{asks.find(([id]) => id === ask)[2]}</p>
        </fieldset>}
        {err && <p role="alert" className="text-[14px] text-del">{err}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {sure ? <><p className="mr-auto basis-full text-[13px] text-soft">Чат и его файлы удалятся навсегда.</p>
            <button type="button" disabled={!!busy} onClick={remove} className="h-10 bg-del px-4 max-md:h-12 max-md:flex-1 text-[14px] font-medium text-ink">{busy === 'remove' ? 'Удаляем' : 'Да, удалить'}</button>
            <button type="button" onClick={() => setSure(false)} className={quiet}>Оставить</button></>
            : <><button type="button" onClick={() => setSure(true)} className="mr-auto flex h-10 max-md:h-12 items-center gap-2 px-2 text-[14px] text-del hover:bg-raise"><Trash2 size={15} />Удалить чат</button>
              <button disabled={!!busy || !title.trim()} className="h-10 bg-brand px-5 max-md:h-12 text-[14px] font-medium text-ink hover:bg-fg disabled:opacity-50">{busy === 'save' ? 'Сохраняем' : 'Сохранить'}</button></>}
        </div>
      </form>
    </dialog>
  )
}
