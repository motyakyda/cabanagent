import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Loader2, RotateCcw } from 'lucide-react'
import { sessions } from './demo'
import { Panel, Status, Timeline, usePlayback } from './session'

function useSeen(threshold = 0.35) {
  const ref = useRef(null), [seen, set] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { set(true); io.disconnect() } }, { threshold })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return [ref, seen]
}
function useCount(on, n, ms) {
  const [i, set] = useState(0)
  useEffect(() => { if (!on || i >= n) return; const id = setTimeout(() => set(i + 1), ms); return () => clearTimeout(id) }, [on, i, n, ms])
  return i
}

const big = 'font-mono text-[clamp(1.9rem,4.4vw,3.9rem)] leading-[1.02] tracking-[-0.05em] text-balance'

export function Demo() {
  const [ref, seen] = useSeen(0.25)
  const [tab, setTab] = useState('diff')
  const s = sessions[0], pb = usePlayback(s, { play: seen })
  return (
    <section id="demo" className="bg-brand text-ink lg:ml-[240px]">
      <div className="px-5 pt-14 pb-5 md:p-10 md:pt-20 lg:p-14 lg:pt-24">
        <h2 className={`max-w-[15ch] ${big}`}>Сначала ломает тестом, потом чинит</h2>
        <p className="mt-5 mb-10 max-w-[52ch] text-[17px] leading-relaxed text-ink/75">Воспроизвести ошибку, исправить, доказать. Нажми на любой шаг, чтобы увидеть, что за ним стоит.</p>
        <div ref={ref} className="bg-ink text-fg shadow-[0_40px_80px_-30px_rgb(0_0_0/.5)]">
          <div className="flex h-12 items-center gap-3 border-b border-line px-5 text-[13px]">
            <span className="truncate font-mono text-soft">{s.repo} / {s.branch}</span>
            <span className="ml-auto shrink-0"><Status pb={pb} /></span>
            <button onClick={() => { setTab('diff'); pb.restart() }} aria-label="Проиграть заново" className="-mr-2 p-2 text-faint transition-transform hover:text-fg active:-rotate-90"><RotateCcw size={14} /></button>
          </div>
          <Bar pb={pb} total={s.steps.length} />
          <div className="grid md:h-[500px] md:grid-cols-[5fr_6fr]">
            <div className="flex h-[400px] min-h-0 min-w-0 flex-col md:h-auto"><Timeline session={s} pb={pb} onOpen={setTab} /></div>
            <div className="flex h-[380px] min-h-0 min-w-0 border-t border-line md:h-auto md:border-t-0 md:border-l"><Panel session={s} pb={pb} tab={tab} setTab={setTab} /></div>
          </div>
        </div>
      </div>
    </section>
  )
}

export const Bar = ({ pb, total }) => (
  <div className="-mt-px h-px bg-line"><div className={`h-px origin-left transition-transform duration-700 ease-out ${pb.done ? 'bg-add' : 'bg-brand'}`} style={{ transform: `scaleX(${pb.i / total})` }} /></div>
)

function Clone() {
  const [ref, seen] = useSeen()
  const lines = [['git clone shop-api', '214 файлов'], ['pip install -r requirements.txt', '9 пакетов'], ['pytest -q', '12 прошли']]
  const i = useCount(seen, lines.length, 850)
  return (
    <div ref={ref} className="bg-panel p-6 font-mono text-[13px] md:p-8">
      {lines.map(([c, r], k) => (
        <div key={c} className={`flex items-center gap-3 py-2.5 transition-opacity duration-300 ${k > i ? 'opacity-20' : ''}`}>
          {k < i ? <Check size={15} className="shrink-0 text-add" /> : <Loader2 size={15} className={`shrink-0 ${k === i ? 'animate-spin text-brand' : 'text-faint'}`} />}
          <span className="truncate">{c}</span><span className={`ml-auto shrink-0 text-faint transition-opacity ${k < i ? '' : 'opacity-0'}`}>{r}</span>
        </div>))}
      <p className={`mt-4 border-t border-line pt-4 text-soft transition-opacity duration-500 ${i < 3 ? 'opacity-0' : ''}`}>Окружение готово к работе</p>
    </div>
  )
}

function Plan() {
  const all = ['Найти, где проверяется токен', 'Написать падающий тест', 'Исправить условие', 'Обновить документацию']
  const [off, setOff] = useState([3])
  return (
    <div className="bg-panel p-6 md:p-8">
      <p className="mb-3 text-[13px] text-faint">План агента. Сними галочку с лишнего.</p>
      {all.map((t, i) => { const on = !off.includes(i); return (
        <label key={t} className="group flex cursor-pointer items-center gap-3 py-2.5 text-[15px]">
          <input type="checkbox" checked={on} onChange={() => setOff(on ? [...off, i] : off.filter((x) => x !== i))} className="peer sr-only" />
          <span className={`grid size-5 shrink-0 place-items-center border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${on ? 'border-brand bg-brand text-ink' : 'border-faint group-hover:border-fg'}`}>{on && <Check size={14} strokeWidth={3} />}</span>
          <span className={`transition-colors ${on ? '' : 'text-faint line-through'}`}>{t}</span>
        </label>) })}
      <p className="mt-3 border-t border-line pt-4 font-mono text-[13px] text-soft tabular-nums">Шагов к выполнению: {4 - off.length}</p>
    </div>
  )
}

function Merge() {
  const [ok, setOk] = useState(false)
  const [ref, seen] = useSeen()
  const draw = (on, d = 0) => ({ strokeDasharray: 1, strokeDashoffset: on ? 0 : 1, transition: `stroke-dashoffset 1s cubic-bezier(.3,.7,.2,1) ${d}s` })
  return (
    <div ref={ref} className="bg-panel p-6 md:p-8">
      <svg viewBox="0 0 440 130" className="w-full overflow-visible" role="img" aria-label={ok ? 'Ветка влита в main' : 'Ветка отделена от main'}>
        <path d="M0 30H440" stroke="var(--color-faint)" strokeWidth="2" fill="none" />
        <path d="M70 30C110 30 100 100 140 100H290" pathLength="1" stroke="var(--color-brand)" strokeWidth="3" fill="none" style={draw(seen, 0.2)} />
        <path d="M290 100C340 100 325 30 375 30" pathLength="1" stroke="var(--color-add)" strokeWidth="3" fill="none" style={draw(ok)} />
        {[20, 70].map((x) => <circle key={x} cx={x} cy="30" r="6" fill="var(--color-soft)" />)}
        {[160, 225, 290].map((x, i) => <circle key={x} cx={x} cy="100" r="7" fill="var(--color-brand)" style={{ opacity: seen ? 1 : 0, transition: `opacity .3s ${0.6 + i * 0.2}s` }} />)}
        <circle cx="375" cy="30" r="10" fill="var(--color-add)" style={{ transformOrigin: '375px 30px', transform: `scale(${ok ? 1 : 0})`, transition: 'transform .4s cubic-bezier(.2,.8,.2,1) .7s' }} />
        <g className="font-mono text-[13px]" fill="var(--color-soft)"><text x="0" y="12">main</text><text x="140" y="126">fix/blank-token</text></g>
      </svg>
      <div className="mt-6 flex items-center gap-4 border-t border-line pt-5 text-[14px]">
        <button onClick={() => setOk(!ok)} className={`h-10 px-4 font-medium transition-colors ${ok ? 'bg-raise hover:bg-line' : 'bg-fg text-ink hover:bg-brand'}`}>{ok ? 'Отменить' : 'Принять правки'}</button>
        <span className="text-soft">{ok ? 'Влито в main' : 'main пока не тронут'}</span>
      </div>
    </div>
  )
}

export function How() {
  return (
    <section id="how" className="px-5 pt-28 md:px-10 lg:pr-14 lg:pl-[296px] lg:pt-40">
      <h2 className={`max-w-[16ch] ${big}`}>Ты ставишь задачу и принимаешь работу</h2>
      <div className="mt-16 lg:mt-24">
        {[['Поднимает проект сам', 'Клонирует репозиторий в отдельный контейнер, ставит зависимости и проверяет, что тесты запускаются.', Clone],
          ['Показывает план', 'В режиме «План» агент сначала расскажет, что собирается делать. Лишнее можно вычеркнуть.', Plan],
          ['Работает в своей ветке', 'Основная ветка не меняется, пока ты не нажмёшь «Принять». Попробуй.', Merge]].map(([t, d, V]) => (
          <div key={t} className="grid grid-cols-[minmax(0,1fr)] gap-8 border-t border-line py-12 md:grid-cols-2 md:gap-14 lg:py-16">
            <div className="md:sticky md:top-16 md:self-start"><h3 className="font-mono text-[clamp(1.4rem,2.3vw,2rem)] leading-tight tracking-[-0.035em] text-balance">{t}</h3>
              <p className="mt-4 max-w-[42ch] text-[17px] leading-relaxed text-soft text-pretty">{d}</p></div>
            <V />
          </div>))}
      </div>
    </section>
  )
}

export function Control() {
  const [a, setA] = useState(null)
  const out = { yes: ['Разрешено один раз', 'База откатилась к начальному состоянию.', 'text-add'], no: ['Запрещено', 'Агент не выполнил команду и ищет другой путь.', 'text-del'] }[a]
  return (
    <section id="control" className="px-5 pt-20 md:px-10 lg:pr-14 lg:pl-[296px] lg:pt-28">
      <h2 className={`max-w-[17ch] ${big}`}>Без твоего «да» ничего опасного</h2>
      <div className={`mt-12 border-2 p-6 transition-colors duration-500 md:p-10 lg:p-14 ${a ? 'border-line' : 'border-brand'}`}>
        <p className="text-[15px] text-soft">Агент просит разрешения выполнить команду, которую нельзя отменить</p>
        <code className="mt-5 block font-mono text-[clamp(1.15rem,3.4vw,2.9rem)] leading-tight tracking-[-0.04em] break-words"><span className="text-faint">$ </span>alembic downgrade base</code>
        <div className="mt-10 flex min-h-12 flex-wrap items-center gap-3" aria-live="polite">
          {out ? <p className="animate-rise text-[17px]"><b className={`font-medium ${out[2]}`}>{out[0]}.</b> <span className="text-soft">{out[1]}</span> <button onClick={() => setA(null)} className="ml-1 text-fg underline underline-offset-4">Спросить снова</button></p>
            : <><button onClick={() => setA('no')} className="h-12 bg-fg px-6 font-medium text-ink transition-colors hover:bg-brand">Запретить</button>
              <button onClick={() => setA('yes')} className="h-12 bg-raise px-6 transition-colors hover:bg-line">Разрешить один раз</button></>}
        </div>
      </div>
    </section>
  )
}

export function Closing() {
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`) }
  return (
    <footer className="mt-32 overflow-hidden lg:mt-48">
      <div className="px-5 md:px-10 lg:pr-14 lg:pl-[296px]">
        <h2 className={big}>Дай ему что-нибудь сломанное</h2>
        <a href="#/task" className="group mt-8 inline-flex h-14 items-center gap-3 bg-brand px-7 text-[17px] font-medium text-ink transition-colors hover:bg-fg">Открыть рабочий экран<ArrowRight size={18} className="transition-transform group-hover:translate-x-1" /></a>
        <p className="mt-16 text-[13px] text-faint">Эксперимент CabanLabs на движке OpenHands. На этой странице показан пример задачи.</p>
      </div>
      {/* Фонарик: буквы загораются жёлтым под курсором. */}
      <div onPointerMove={move} aria-hidden="true" className="relative mt-6 h-[.86em] text-center font-mono text-[27vw] leading-[.95] font-semibold tracking-[-0.08em] select-none lg:pl-[220px] lg:text-[24vw]"
        style={{ color: 'transparent', backgroundImage: 'radial-gradient(circle 24vw at var(--x,72%) var(--y,30%), var(--color-brand), var(--color-raise) 78%)', backgroundClip: 'text', WebkitBackgroundClip: 'text' }}>кабан</div>
    </footer>
  )
}
