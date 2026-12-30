import { useState } from 'react'
import { Face } from './Logo'

// Предпросмотр браузера агента: последний снимок страницы и корги там, где агент нажал.
export default function Browser({ shots, live }) {
  const [ratio, setRatio] = useState(16 / 10)
  const last = shots.at(-1), at = shots.findLast((s) => s.cursor)?.cursor
  if (!last) return <p className="p-4 text-[13px] text-faint">Когда агент откроет страницу, она появится здесь.</p>
  return <div className="p-3">
    <p className="mb-2 flex items-center gap-2 border border-line bg-ink px-3 py-1.5 font-mono text-xs text-soft">{live && <i className="size-1.5 shrink-0 animate-pulse rounded-full bg-brand" />}<span className="truncate">{last.url || 'about:blank'}</span></p>
    <div className="relative overflow-hidden border border-line bg-white" style={{ aspectRatio: ratio }}>
      <img src={last.shot} alt="Что сейчас видит агент" onLoad={(e) => setRatio(e.target.naturalWidth / e.target.naturalHeight)} className="block h-full w-full" />
      {at && <span aria-hidden="true" className="pointer-events-none absolute transition-[left,top] duration-700 ease-[cubic-bezier(.16,1,.3,1)]" style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>
        {last.cursor && <i key={last.id} className="absolute -top-3 -left-3 size-6 animate-ping rounded-full border-2 border-brand [animation-iteration-count:3]" />}
        <span className="absolute top-0 left-0 block drop-shadow-[0_2px_4px_rgb(0_0_0/.6)]"><Face pet="corgi" size={30} /></span>
      </span>}
    </div>
  </div>
}
