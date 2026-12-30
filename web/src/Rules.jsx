import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import Logo from './Logo'
import { api, setMe } from './api'

// Версия совпадает с RULES в server/caban/app.py. Поменял текст: поменяй обе, и согласие спросится заново.
export const VERSION = '2026-12-30'
const text = [
  ['Отвечаешь ты', ['Агент делает то, о чём ты просишь. За свои задачи, за то, что агент сделал по ним, и за то, как ты используешь результат, отвечаешь ты сам, даже если нарушил эти правила или агент понял тебя неверно.', 'Агент ошибается. Проверяй код и команды до того, как запускать их на важных системах.']],
  ['Что запрещено', ['Создавать и распространять вредоносные программы: вирусы, шифровальщики, программы для кражи данных и слежки.', 'Взламывать чужие системы и аккаунты и искать в них уязвимости без разрешения владельца.', 'Проводить атаки, в том числе DDoS, рассылать спам и обманывать людей.', 'Делать с помощью сервиса что-либо ещё, что нарушает закон.']],
  ['Режим Aliberated', ['Он только для легальной кибербезопасности: своих систем, учебных заданий и проверок, на которые есть разрешение владельца. Все запреты выше действуют и в нём.']],
  ['Блокировка', ['За нарушение администратор может закрыть аккаунт. Решение он принимает вручную.']],
  ['Согласие', ['Мы записываем, кто согласился с правилами, когда и с какой версией. Если правила изменятся, спросим ещё раз.']],
]

export const accept = (what) => api('/agree', { what, version: VERSION }).then(setMe)

const Text = () => text.map(([title, list]) => <section key={title} className="mt-7 first:mt-0"><h2 className="text-[16px] font-medium">{title}</h2>
  {title === 'Что запрещено' ? <ul className="mt-2 grid gap-2">{list.map((t) => <li key={t} className="flex gap-3 text-[15px] leading-relaxed text-soft"><i className="mt-[.65em] size-1.5 shrink-0 bg-del" />{t}</li>)}</ul>
    : list.map((t) => <p key={t} className="mt-2 text-[15px] leading-relaxed text-soft">{t}</p>)}</section>)

// Галочка согласия. Ссылка открывается рядом, чтобы не потерять заполненную форму.
export function Agree({ on, set, error, link = true }) {
  return <div><label className="flex cursor-pointer items-start gap-3 text-[14px] leading-snug">
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} aria-invalid={!!error} className="peer sr-only" />
    <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${on ? 'border-brand bg-brand text-ink' : error ? 'border-del' : 'border-faint'}`}>{on && <Check size={14} strokeWidth={3} />}</span>
    <span>Я прочитал {link ? <a href="#/rules" target="_blank" className="text-brand underline underline-offset-4 hover:text-fg">правила</a> : 'правила'} и согласен</span></label>
    {error && <p className="mt-1.5 text-[13px] text-del">{error}</p>}</div>
}

// Окно для тех, кто ещё не принял текущую версию. Закрыть его нельзя: принять или выйти.
export function Consent() {
  const box = useRef(null), [on, setOn] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { box.current.showModal() }, [])
  const run = async (f) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(e.message); setBusy(false) } }
  const yes = () => { if (!on) return setErr('Сначала поставь галочку'); run(() => accept('rules')) }
  const out = () => run(async () => { await api('/logout', {}); setMe(null) })
  return (
    <dialog ref={box} onCancel={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === 'Escape') e.preventDefault() }} aria-labelledby="rules-title" className="animate-arrive m-auto w-[min(560px,calc(100vw-24px))] border border-line bg-panel p-0 text-fg backdrop:bg-ink/85">
      <div className="flex max-h-[calc(100dvh-48px)] flex-col">
        <h1 id="rules-title" className="border-b border-line px-6 py-5 font-mono text-[1.45rem] leading-tight">Правила сервиса</h1>
        <div tabIndex={0} className="min-h-0 flex-1 overflow-y-auto px-6 py-5 focus-visible:outline-none"><Text /></div>
        <div className="grid gap-4 border-t border-line px-6 py-5">
          <Agree on={on} set={(v) => { setOn(v); setErr('') }} link={false} />
          {err && <p role="alert" className="text-[13px] text-del">{err}</p>}
          <div className="grid grid-cols-2 gap-2 text-[14px]"><button type="button" disabled={busy} onClick={out} className="h-11 border border-line hover:bg-raise">Выйти</button><button type="button" disabled={busy} onClick={yes} className={`h-11 bg-brand font-medium text-ink transition-colors hover:bg-fg ${on ? '' : 'opacity-50'}`}>Продолжить</button></div>
        </div>
      </div>
    </dialog>
  )
}

export default function Rules() {
  return <main className="mx-auto max-w-[680px] px-5 py-6 pb-20">
    <a href="#/" className="inline-block"><Logo /></a>
    <h1 className="mt-14 font-mono text-[2.1rem] leading-tight tracking-[-0.045em]">Правила сервиса</h1>
    <p className="mt-2 mb-10 text-[14px] text-faint">Версия от 30 декабря 2026 года</p>
    <Text />
    <a href="#/new" className="mt-12 flex w-fit items-center gap-2 text-[14px] text-soft hover:text-fg"><ArrowLeft size={15} />К задачам</a>
  </main>
}
