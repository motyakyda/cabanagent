"""Шлюз для песочницы. Внутри песочницы есть только токен задачи, настоящие ключи подставляются здесь."""
import base64
import hmac
import json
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
LIMITS = (0, 32_000, 64_000, 100_000)  # со скольких токенов сжимать, 0 выключает
USUAL = 64_000
MARK = 'You are maintaining a context-aware state summary'  # начало инструкции, с которой движок просит пересказ
active = {}       # id задачи → сжатие, которое идёт сейчас
ears = {}         # id разговора → очереди открытых лент
squeezing = set()  # для этих задач сжатие уже заказано
fresh, least = set(), {}  # только что сжатые; размер сразу после сжатия
overgrown = None  # что делать, когда разговор вырос; ставит app.py


def tell(t, item):
    for ear in ears.get(t['convs'][-1] if t['convs'] else '', ()):
        ear.put_nowait(item)


def progress(id):
    a = active.get(id)
    return {'t': 'compact', 'on': True, 'passed': round(time.time() - a['at'], 1), 'eta': a['eta']} if a and time.time() - a['at'] < 600 else None


def guess(size):
    """Сколько секунд займёт пересказ: по прошлым разам, с поправкой на размер."""
    past = store.get('compacts', [])
    if not past:
        return 20
    usual, sec = statistics.median(p[0] for p in past), statistics.median(p[1] for p in past)
    return round(min(180, max(3, sec * (0.6 + 0.4 * min(4, size / max(1, usual))))), 1)


def weigh(t, body):
    """Примерный размер разговора в токенах. Перерос порог из настроек: заказываем сжатие."""
    id, size = t['id'], len(re.sub(rb'data:image/[^"]+', b'', body)) // 4
    if id in fresh:
        fresh.discard(id)
        least[id] = size
    limit = t['user'].get('compact', USUAL)
    # После сжатия ждём, пока разговор заметно подрастёт, иначе сжимали бы на каждом шаге.
    if limit and overgrown and id not in squeezing and size > max(limit, least.get(id, 0) * 1.25):
        squeezing.add(id)
        overgrown(t)


async def watch(t, size, send):
    """Проводит запрос на пересказ и сообщает ленте, когда он начался и закончился."""
    id, mine = t['id'], {'at': time.time(), 'eta': guess(size)}
    active[id] = mine
    tell(t, progress(id))

    def end(ok):
        if active.get(id) is mine:
            del active[id]
            fresh.add(id)
            tell(t, {'t': 'compact', 'on': False})
            if ok:
                store.put('compacts', (store.get('compacts', []) + [[size, round(time.time() - mine['at'], 1)]])[-20:])
    try:
        r = await send
    except BaseException:
        end(False)
        raise
    if not isinstance(r, StreamingResponse):
        end(False)
        return r
    body = r.body_iterator

    async def through():
        done = False
        try:
            async for part in body:
                yield part
            done = True
        finally:
            end(done and r.status_code == 200)
    r.body_iterator = through()
    return r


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
    if not summary:
        weigh(t, body)
    send = relay('POST', f'{store.MODELS}/v1/{path}', {'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'Accept': req.headers.get('accept', '*/*')}, body)
    return await (watch(t, len(body), send) if summary else send)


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
