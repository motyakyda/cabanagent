"""Шлюз для песочницы. Внутри песочницы есть только токен задачи, настоящие ключи подставляются здесь."""
import base64
import hmac
import json
import math
import re
import statistics
import time

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from starlette.background import BackgroundTask

from . import store

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
http = httpx.AsyncClient(timeout=httpx.Timeout(600, connect=15), limits=httpx.Limits(max_connections=20), follow_redirects=False)
PUSH = {}  # id задачи → до какого момента можно отправлять ветку; открывает только кнопка «Создать PR»
BIG = 64 * 1024 * 1024
deny = lambda code, text: JSONResponse({'error': {'message': text, 'type': 'caban_gate'}}, code)


# Компакт. Все запросы к модели идут через шлюз, поэтому здесь видно и размер разговора, и начало и конец сжатия.
WINDOW = 1_000_000  # контекст DeepSeek V4.1 Flash по документации
LIMITS = 16_000, 800_000  # со скольких токенов можно сжимать, а 0 выключает
USUAL = 64_000
MARK = 'You are maintaining a context-aware state summary'  # начало инструкции, с которой движок просит пересказ
active = {}       # id задачи → сжатие, которое идёт сейчас
ears = {}         # id разговора → очереди открытых лент
squeezing = set()  # для этих задач сжатие уже заказано
fresh, least = set(), {}  # только что сжатые; размер сразу после сжатия
overgrown = None  # что делать, когда разговор вырос; ставит app.py
squeezed = None   # и когда он сжат


def tell(t, item):
    for ear in ears.get(t['convs'][-1] if t['convs'] else '', ()):
        ear.put_nowait(item)


def progress(id):
    a = active.get(id)
    if a and time.time() - a.at < 600:
        return {'t': 'compact', 'on': True, 'run': a.at, 'passed': round(time.time() - a.at, 1), 'eta': round(a.total(), 1)}


# Пока своих замеров нет: примерно так прошло первое настоящее сжатие, около 75 секунд.
FIRST = {'size': 26_000, 'model': '', 'wait': 3, 'think': 4000, 'think_s': 32, 'text': 5000, 'text_s': 40}


class Squeeze:
    """Одно сжатие. Время складывается из ожидания, раздумий и самого текста, и по ходу каждая часть уточняется."""

    def __init__(self, size, model, past, now=None):
        self.at, self.size, self.model = now or time.time(), size, model
        self.n = {'think': 0, 'text': 0}  # сколько символов пришло
        self.t = {'think': None, 'text': None}  # когда часть началась
        near = [p for p in past if p['model'] == model] or past or [FIRST]
        self.near = sorted(near, key=lambda p: abs(math.log(max(1, p['size']) / max(1, size))))[:12]

    def add(self, part, count, now=None):
        self.t[part] = self.t[part] or now or time.time()
        self.n[part] += count

    def rest(self, part, now):
        """Сколько секунд ещё займёт часть: ждём обычную длину, скорость берём настоящую."""
        n, sec = self.n[part], now - self.t[part] if self.t[part] else 0
        longer = [p[part] for p in self.near if p[part] > n]
        whole = statistics.mean(longer) if longer else n * 1.1
        rate = self.usual(part)
        if part == 'text' and not n and self.t['think']:  # по раздумьям уже видно, быстрая ли модель сегодня
            think, sec_t = self.usual('think'), now - self.t['think']
            rate *= (self.n['think'] + think * 2) / (sec_t + 2) / think
        return (whole - n) / ((n + rate * 2) / (sec + 2))

    def usual(self, part):
        past = [p[part] / p[part + '_s'] for p in self.near if p[part] and p[part + '_s'] > 0.2]
        return statistics.median(past) if past else 120

    def total(self, now=None):
        now = now or time.time()
        left = 0 if self.t['think'] or self.t['text'] else max(0.5, statistics.median(p['wait'] for p in self.near) - (now - self.at))
        if not self.t['text']:
            left += self.rest('think', now)
        return now - self.at + left + self.rest('text', now)

    def record(self, now=None):
        now = now or time.time()
        text = self.t['text'] or now
        think = self.t['think'] or text
        return {'size': self.size, 'model': self.model, 'wait': round(think - self.at, 2), 'think': self.n['think'], 'think_s': round(text - think, 2), 'text': self.n['text'], 'text_s': round(now - text, 2)}


def edge(model):
    """Размер, больше которого разговор не пускаем: пятая часть контекста остаётся на ответ и следующий шаг."""
    return int(store.get('windows', {}).get(model, WINDOW) * 0.8)


def weigh(t, size):
    """Модель прочитала size токенов. Разговор перерос порог или почти занял контекст: заказываем сжатие."""
    id = t['id']
    if id in fresh:
        fresh.discard(id)
        least[id] = size
    store.patch(id, size=size)
    tell(t, {'t': 'size', 'tokens': size})
    limit, top = (store.user(t['n']) or t['user']).get('compact', USUAL), edge(t['model'])
    # После сжатия ждём, пока разговор заметно подрастёт, иначе сжимали бы на каждом шаге. У края контекста ждать нельзя.
    if overgrown and id not in squeezing and (size > top or limit and size > max(limit, least.get(id, 0) * 1.25)):
        squeezing.add(id)
        overgrown(t)


FULL = re.compile(r'context.{0,20}(?:length|window|limit)|prompt is too long|too many tokens', re.I)


def measured(t, r, rough):
    """Пропускает ответ модели насквозь и в конце узнаёт из него настоящий размер разговора."""
    body = r.body_iterator

    async def through():
        parts = []
        async for part in body:
            parts.append(part)
            yield part
        try:
            x = json.loads(b''.join(parts))
        except ValueError:
            x = {}
        x = x if isinstance(x, dict) else {}
        if r.status_code == 200:
            use = x.get('usage') or {}
            weigh(t, (use.get('prompt_tokens') or 0) + (use.get('completion_tokens') or 0) or rough)
        elif r.status_code in (400, 413) and FULL.search(said := json.dumps(x, ensure_ascii=False)):
            # Контекст у модели меньше, чем мы думали. Движок сожмёт разговор сам, а мы запомним предел.
            m = re.search(r'maximum context length (?:is|of) (\d{4,})', said)
            store.put('windows', {**store.get('windows', {}), t['model']: max(20_000, int(m[1]) if m else rough)})
    r.body_iterator = through()
    return r


async def watch(t, url, headers, data):
    """Проводит запрос на пересказ. Модель просим отвечать потоком, чтобы видеть, сколько уже написано, а движку отдаём обычный цельный ответ."""
    id, mine = t['id'], Squeeze(len(json.dumps(data, ensure_ascii=False)), data['model'], store.get('squeezes', []))
    active[id] = mine
    tell(t, progress(id))
    trail = []

    def end(ok):
        if active.get(id) is mine:
            del active[id]
            fresh.add(id)
            tell(t, {'t': 'compact', 'on': False})
            if ok:
                if squeezed:
                    squeezed(t)
                store.put('squeezes', (store.get('squeezes', []) + [mine.record()])[-60:])
                sec = time.time() - mine.at
                miss = [round(100 * abs(next((e for a, e in reversed(trail) if a <= sec * k), sec) - sec) / sec) for k in (0.1, 0.5, 0.8)]
                print(f'compact {id}: {sec:.1f} s, off by {miss} % at 10/50/80 % of the way', flush=True)
    body = json.dumps({**data, 'stream': True, 'stream_options': {'include_usage': True}}, ensure_ascii=False).encode()
    try:
        r = await relay('POST', url, {**headers, 'Accept': 'text/event-stream', 'Accept-Encoding': 'identity'}, body)
    except BaseException:
        end(False)
        raise
    if not isinstance(r, StreamingResponse) or r.status_code != 200 or 'event-stream' not in r.headers.get('content-type', ''):
        end(False)  # ошибка или модель не умеет потоком: отдаём как есть
        return r

    async def whole():
        out, msg, stop, told, tail, done = {}, {'role': 'assistant', 'content': ''}, None, 0, b'', False
        try:
            async for part in r.body_iterator:
                *lines, tail = (tail + part).split(b'\n')
                for line in lines:
                    if not line.startswith(b'data:') or line[5:].strip() in (b'', b'[DONE]'):
                        continue
                    x = json.loads(line[5:])
                    if x.get('error'):
                        raise RuntimeError('Модель прервала пересказ')
                    out = {**out, **{k: x[k] for k in ('id', 'created', 'model', 'usage') if x.get(k)}}
                    for c in x.get('choices') or []:
                        d, stop = c.get('delta') or {}, c.get('finish_reason') or stop
                        for k, kind in (('reasoning_content', 'think'), ('reasoning', 'think'), ('content', 'text')):
                            if d.get(k):
                                msg[k] = msg.get(k, '') + d[k]
                                mine.add(kind, len(d[k]))
                if time.time() - told > 0.7:
                    told = time.time()
                    now = progress(id)
                    if now and active.get(id) is mine:
                        trail.append((now['passed'], now['eta']))
                        tell(t, now)
                    yield b' '  # пробел перед JSON ничего не меняет, но так видно, что движок ещё ждёт
            if not stop:
                raise RuntimeError('Пересказ оборвался')
            yield json.dumps({**out, 'object': 'chat.completion', 'choices': [{'index': 0, 'message': msg, 'finish_reason': stop}]}, ensure_ascii=False).encode()
            done = True
        finally:
            end(done)
    return StreamingResponse(whole(), 200, {'content-type': 'application/json'}, background=r.background)


def by_token(token):
    id, _, mark = (token or '').partition('.')
    t = store.task(id)
    if not t or not hmac.compare_digest(mark.encode(), store.sign('gate:' + id).encode()):
        return None
    u = store.user(t['n'])
    return {**t, 'user': u} if u and not u['blocked'] else None


def token_for(id):
    return f"{id}.{store.sign('gate:' + id)}"


async def relay(method, url, headers, body, params=None):
    for last in (False, True):
        try:
            r = await http.send(http.build_request(method, url, headers=headers, content=body, params=params), stream=True)
            break
        except httpx.HTTPError as e:
            # Соединение из запаса могли закрыть с той стороны, пока оно лежало без дела: повторяем один раз.
            if last or not isinstance(e, (httpx.RemoteProtocolError, httpx.ReadError)):
                return deny(502, f'Сервер не ответил: {type(e).__name__}')
    keep = {k: v for k, v in r.headers.items() if k.lower() in ('content-type', 'content-encoding', 'cache-control', 'retry-after')}
    return StreamingResponse(r.aiter_raw(), r.status_code, keep, background=BackgroundTask(r.aclose))


@app.post('/llm/v1/{path:path}')
async def llm(path: str, req: Request):
    t = by_token(req.headers.get('authorization', '').removeprefix('Bearer '))
    if not t:
        return deny(401, 'Неизвестная задача')
    if path not in ('chat/completions', 'responses'):
        return deny(404, 'Такого адреса здесь нет')
    body = await req.body()
    try:
        # Модель берём из чата, а не из запроса: человек может сменить её посреди разговора.
        data = json.loads(body)
        data['model'] = model = t['model']
        body = json.dumps(data, ensure_ascii=False).encode()
    except (ValueError, TypeError):
        return deny(400, 'Непонятный запрос')
    key = next((k['value'] for k in t['user']['keys'] if model in k['models']), None)
    if not key:
        return deny(401, 'Не задан ключ CabanLabs для этой модели')
    first = (data.get('messages') or [{}])[0]
    text = first.get('content') if isinstance(first, dict) else ''
    text = text if isinstance(text, str) else ''.join(c.get('text', '') for c in text or [] if isinstance(c, dict))
    summary = text.startswith(MARK)
    url, headers = f'{store.MODELS}/v1/{path}', {'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'}
    if summary and path == 'chat/completions' and not data.get('stream'):
        return await watch(t, url, headers, data)
    r = await relay('POST', url, {**headers, 'Accept': req.headers.get('accept', '*/*'), 'Accept-Encoding': 'identity'}, body)
    if summary or not isinstance(r, StreamingResponse):
        return r
    return measured(t, r, len(re.sub(rb'data:image/[^"]+', b'', body)) // 4)


def refs(body):
    """Ветки из команды git push: формат pkt-line, список кончается пакетом 0000."""
    out, i = [], 0
    while True:
        n = int(body[i:i + 4], 16)
        if n == 0:
            return out
        if n < 5:
            raise ValueError('pkt')
        out.append(body[i + 4:i + n].split(b'\0')[0].decode().split()[2])
        i += n


@app.api_route('/git/{token}/{repo:path}', methods=['GET', 'POST'])
async def git(token: str, repo: str, req: Request):
    t = by_token(token)
    m = re.fullmatch(r'([\w.-]+/[\w.-]+?)\.git/(info/refs|git-upload-pack|git-receive-pack)', repo)
    if not t or not m or m[1] != t['repo']:
        return deny(404, 'Нет такого репозитория')
    service = req.query_params.get('service') if m[2] == 'info/refs' else m[2]
    if service not in ('git-upload-pack', 'git-receive-pack') or (req.method == 'GET') != (m[2] == 'info/refs'):
        return deny(400, 'Непонятный запрос')
    if int(req.headers.get('content-length') or 0) > BIG:
        return deny(413, 'Слишком большая отправка')
    body = await req.body()
    if len(body) > BIG:
        return deny(413, 'Слишком большая отправка')
    if service == 'git-receive-pack':
        if PUSH.get(t['id'], 0) < time.time():
            return deny(403, 'Отправку подтверждает человек кнопкой «Создать PR»')
        if req.method == 'POST':
            try:
                if req.headers.get('content-encoding') or any(r != f"refs/heads/{t['branch']}" for r in refs(body)):
                    raise ValueError('ref')
            except (ValueError, IndexError):
                return deny(403, 'Можно отправить только ветку этой задачи')
    headers = {k: v for k, v in req.headers.items() if k in ('content-type', 'accept', 'content-encoding', 'git-protocol')}
    headers['User-Agent'] = 'git/caban-gate'
    if t['user']['github']:
        headers['Authorization'] = 'Basic ' + base64.b64encode(f"x-access-token:{t['user']['github']['token']}".encode()).decode()
    return await relay(req.method, f'https://github.com/{m[1]}.git/{m[2]}', headers, body or None, dict(req.query_params))


@app.get('/health')
def health():
    return Response('ok')
