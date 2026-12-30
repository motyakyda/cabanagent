import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getPrefs, setPrefs } from './prefs'

// Общение с сервером. Все ошибки приходят обычным Error с текстом, который можно показать.
export async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
  let r
  try {
    r = await fetch('/api' + path, { method, headers: { 'X-Caban': '1', ...(getPrefs().space && { 'X-Space': String(getPrefs().space) }), ...(body !== undefined && { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch { throw new Error('Нет связи с сервером') }
  const d = await r.json().catch(() => null)
  if (r.ok && d !== null) return d
  if (r.status === 401) setMe(null)
  throw Object.assign(new Error(typeof d?.detail === 'string' ? d.detail : r.status === 422 ? 'Проверь, что всё заполнено верно' : 'Сервер временно не отвечает'), { status: r.status })
}

export async function upload(file) {
  if (file.size > 25 * 2 ** 20) throw new Error('Файл больше 25 МБ')
  let r
  try { r = await fetch('/api/uploads?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'X-Caban': '1', ...(getPrefs().space && { 'X-Space': String(getPrefs().space) }) }, body: file }) } catch { throw new Error('Нет связи с сервером') }
  const d = await r.json().catch(() => null)
  if (r.ok && d) return d
  throw new Error(typeof d?.detail === 'string' ? d.detail : r.status === 413 ? 'Файл больше 25 МБ' : 'Не получилось загрузить файл')
}

function box(value) {
  const subs = new Set()
  const set = (v) => { value = v; subs.forEach((f) => f()) }
  return [() => value, set, () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => value)]
}

// Кто вошёл: undefined пока не знаем, null никто.
export const [getMe, setMe, useMe] = box(undefined)
export const [getModels, setModels, useModels] = box([])
export const [getRepos, setRepos, useRepos] = box([])
export const [getTasks, setTasks, useTasks] = box(null)

// Модель по умолчанию: выбранная в настройках, иначе DeepSeek, иначе первая из списка.
// На выбор одна работающая модель. Какой именно DeepSeek доступен, решают ключи: берём основной v4.1, а не снимки с датой.
export const FREE = 'deepseek-v4.1-flash-aliberated' // на неё идут запросы в режиме Aliberated
export const modelOf = (all, list = all.filter((m) => !/aliberated/i.test(m))) => list.find((m) => /^deepseek-v4\.1[a-z-]*$/i.test(m)) || list.find((m) => /deepseek/i.test(m)) || ''
export const nameOf = (id) => (id === FREE ? 'DeepSeek v4.1 Aliberated' : /deepseek/i.test(id) ? 'DeepSeek v4.1 (Last)' : id)
export const menu = (list) => [{ value: modelOf(list), label: 'DeepSeek v4.1 (Last)', brand: 'deepseek', note: modelOf(list) ? '' : 'Нужен ключ с доступом к DeepSeek' }, { value: 'soon', label: 'GPT 6.3 Astra (скоро)', brand: 'gpt', disabled: true }]

export function enter(me) {
  // Сервер говорит, в каком пространстве мы на самом деле: из команды могли исключить.
  if (getMe()?.space !== me.space) setTasks(null)
  if (getPrefs().space !== me.space) setPrefs({ space: me.space })
  setMe(me)
  if (!getPrefs().name && me.name) setPrefs({ name: me.name })
  refresh()
}
export function refresh() {
  const me = getMe()
  if (me?.keys.length) api('/models').then(setModels, () => setModels([])); else setModels([])
  if (me?.github) api('/repos').then(setRepos, () => setRepos([])); else setRepos([])
}
export const hello = () => api('/me').then(enter, (e) => { if (e.status !== 401) setMe(false) })

// Переход между личным пространством и командой.
export async function go(space) {
  const old = getPrefs().space
  setPrefs({ space })
  try { const me = await api('/me'); enter(me); if (location.hash.startsWith('#/task')) location.hash = '#/new' } catch (e) { setPrefs({ space: old }); throw e }
}

export const going = (s) => ['running', 'setup', 'queued', 'waking'].includes(s)
export const loadTasks = () => api('/tasks').then((next) => {
  const old = getTasks()
  // Сообщаем о задаче, которая остановилась при нас, если вкладку не видно.
  if (old && document.hidden && getPrefs().notify && window.Notification?.permission === 'granted') for (const t of next) {
    const was = old.find((x) => x.id === t.id)
    if (was && going(was.status) && !going(t.status)) try { new Notification(t.status === 'waiting_for_confirmation' ? 'Нужен твой ответ' : stateOf(t.status, t.phase).label, { body: t.title }) } catch {}
  }
  setTasks(next)
  return next
})

// Список задач обновляется чаще, пока что-то работает.
export function usePoll() {
  const [bad, setBad] = useState('')
  useEffect(() => {
    let id, off = false
    const tick = async () => {
      let next = getTasks()
      try { next = await loadTasks(); setBad('') } catch (e) { setBad(e.message); if (e.status === 403) hello() }
      if (!off) id = setTimeout(tick, next?.some((t) => going(t.status)) ? 4000 : 15000)
    }
    tick()
    return () => { off = true; clearTimeout(id) }
  }, [])
  return bad
}

export function stateOf(status, phase, blank, place) {
  if (status === 'queued') return { kind: 'wait', label: place ? `В очереди: ${place}` : 'В очереди' }
  if (status === 'waking') return { kind: 'run', label: 'Просыпается' }
  if (status === 'asleep') return { kind: 'stop', label: 'Песочница спит' }
  if (status === 'setup') return { kind: 'run', label: 'Готовит папку' }
  if (status === 'running' || (status === 'idle' && blank)) return { kind: 'run', label: phase === 'plan' ? 'Думает над планом' : 'Работает' }
  if (status === 'waiting_for_confirmation') return { kind: 'ask', label: 'Нужен ответ' }
  if (status === 'finished' || status === 'idle') return phase === 'plan' ? { kind: 'ask', label: 'План готов', plan: true } : { kind: 'done', label: 'Готово' }
  if (status === 'paused') return { kind: 'stop', label: 'Остановлен' }
  if (status === 'lost') return { kind: 'bad', label: 'Нет связи' }
  if (!status) return { kind: 'run', label: 'Открываем' }
  return { kind: 'bad', label: 'Ошибка' }
}

// Живая лента задачи. Шаги с одинаковым id дополняют друг друга: сначала действие, потом его результат.
export function useStream(id, turn) {
  const [s, set] = useState({ items: [], status: null, tokens: 0, zero: 0, compact: null })
  const cur = useRef(null)
  useEffect(() => {
    const es = new EventSource(`/api/tasks/${id}/stream`)
    cur.current = { map: new Map(), status: null, tokens: 0, zero: 0, compact: null }
    es.onmessage = (e) => {
      const c = cur.current
      for (const i of JSON.parse(e.data)) {
        if (i.t === 'reset') { c.map = new Map(); c.fresh = true; c.compact = null; c.zero = 0 } else if (i.t === 'status') c.status = i.status || c.status
        else if (i.t === 'usage') c.tokens = i.tokens
        else if (i.t === 'zero') c.zero = i.tokens // счётчик начинается заново после сжатия
        else if (i.t === 'compact') c.compact = i.on ? { run: i.run, at: Date.now() - i.passed * 1000, eta: i.eta } : null
        else if (i.t || c.map.has(i.id)) c.map.set(i.id, { ...c.map.get(i.id), ...i })
      }
      set({ items: [...c.map.values()], status: c.status, tokens: Math.max(0, c.tokens - c.zero), zero: c.zero, compact: c.compact })
    }
    es.onerror = () => { if (es.readyState === 2) { set((v) => ({ ...v, status: 'lost' })); api('/me').catch(() => {}) } }
    return () => es.close()
  }, [id, turn])
  return s
}
