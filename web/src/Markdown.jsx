import { createContext, useContext } from 'react'
import { Download, FileText } from 'lucide-react'

// Адрес, по которому скачиваются файлы текущей задачи.
export const Files = createContext('')

function File({ name, path }) {
  const base = useContext(Files), leaf = path.split('/').pop()
  if (!base) return name
  return <a href={`${base}?path=${encodeURIComponent(path)}`} download={leaf} aria-label={`Скачать ${leaf}`} className="my-1 flex w-full max-w-sm items-center gap-3 border border-line bg-panel px-3 py-2.5 whitespace-normal transition-colors hover:border-brand">
    <FileText size={18} className="shrink-0 text-brand" /><span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{name}</span><span className="block truncate font-mono text-xs text-faint">{leaf}</span></span><Download size={16} className="shrink-0 text-soft" /></a>
}

// Небольшой разбор разметки из ответов модели. Собирает React-узлы, поэтому чужой HTML выполниться не может.
const inline = (s) => s.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\[[^\]\n]+\]\((?:file|sandbox):[^)\n]+\))/g).map((p, i) => {
  if (i % 2 === 0) return p
  if (p[0] === '`') return <code key={i} className="bg-raise px-1 py-0.5 font-mono text-[.88em] break-words">{p.slice(1, -1)}</code>
  if (p[0] === '*') return <b key={i} className="font-semibold">{p.slice(2, -2)}</b>
  const [, t, u] = p.match(/^\[([^\]]+)\]\((.+)\)$/)
  const file = u.match(/^(?:file|sandbox):(?:\/\/)?(.+)$/)
  if (file) return <File key={i} name={t} path={file[1].trim()} />
  return <a key={i} href={u} target="_blank" rel="noreferrer noopener" className="text-brand underline underline-offset-4">{t}</a>
})
const mark = /^\s*(?:[-*]|(\d+)[.)])\s+/

export default function Markdown({ text }) {
  const out = [], L = text.split('\n')
  for (let i = 0; i < L.length;) {
    if (/^\s*```/.test(L[i])) {
      const body = []
      for (i++; i < L.length && !/^\s*```/.test(L[i]); i++) body.push(L[i])
      i++
      out.push(<pre key={i} className="overflow-x-auto bg-raise px-4 py-3 font-mono text-[12.5px] leading-[1.7]">{body.join('\n')}</pre>)
    } else if (/^#{1,6}\s/.test(L[i])) out.push(<p key={i} className="pt-1 font-semibold">{inline(L[i++].replace(/^#+\s/, ''))}</p>)
    else if (mark.test(L[i])) {
      const rows = []
      while (i < L.length && (mark.test(L[i]) || (/^\s+\S/.test(L[i]) && rows.length))) {
        const m = L[i].match(mark)
        if (m) rows.push([m[1] || '', L[i].replace(mark, '')]); else rows[rows.length - 1][1] += ' ' + L[i].trim()
        i++
      }
      out.push(<ul key={i} className="grid gap-1.5">{rows.map(([n, t], k) => <li key={k} className="flex gap-3"><span className="shrink-0 text-faint tabular-nums">{n ? `${n}.` : '•'}</span><span className="min-w-0">{inline(t)}</span></li>)}</ul>)
    } else if (!L[i].trim()) i++
    else {
      const body = []
      while (i < L.length && L[i].trim() && !mark.test(L[i]) && !/^\s*```|^#{1,6}\s/.test(L[i])) body.push(L[i++])
      out.push(<p key={i} className="whitespace-pre-wrap">{inline(body.join('\n'))}</p>)
    }
  }
  return <div className="grid min-w-0 gap-3 text-[15px] leading-relaxed break-words [&>*]:min-w-0">{out}</div>
}
