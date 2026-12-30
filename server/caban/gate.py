"""Шлюз для песочницы. Внутри песочницы есть только токен задачи, настоящие ключи подставляются здесь."""
import base64
import hmac
import json
import re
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
    return await relay('POST', f'{store.MODELS}/v1/{path}', {'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'Accept': req.headers.get('accept', '*/*')}, body)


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
