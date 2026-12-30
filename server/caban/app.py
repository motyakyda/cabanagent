"""API сайта: вход, ключи, задачи, живая лента, правки, просмотр и Pull Request."""
import asyncio
import hmac
import json
import mimetypes
import posixpath
import re
import secrets
import time
from pathlib import Path

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from urllib.parse import quote
from starlette.background import BackgroundTask
from . import boxes, engine, gate, store
from .engine import Trouble, folder, q

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
web = httpx.AsyncClient(timeout=30, headers={'User-Agent': 'caban-agent'})
jobs = set()
LIMIT = 2    # задач одновременно у одного человека
TOTAL = 3    # и у всех вместе: на ноде одно ядро, и оно нужно ещё и API
PEOPLE = 30  # мест на диске ноды
RULES = '2026-12-30'  # версия правил. Меняется вместе с текстом в web/src/Rules.jsx, и тогда согласие спрашивается заново
FREE = 'deepseek-v4.1-flash-aliberated'
stop = lambda code, text: HTTPException(code, text)


@app.exception_handler(Trouble)
async def trouble(_, e):
    return JSONResponse({'detail': str(e)}, 502)


@app.exception_handler(HTTPException)
async def refused(_, e):
    return JSONResponse({'detail': e.detail}, e.status_code)


@app.middleware('http')
async def guard(req, nxt):
    # Чужая страница не сможет отправить запрос от имени владельца: свой заголовок с другого сайта не поставить.
    if req.method not in ('GET', 'HEAD') and req.headers.get('x-caban') != '1':
        return JSONResponse({'detail': 'Запрос не с этого сайта'}, 403)
    r = await nxt(req)
    r.headers.setdefault('Cache-Control', 'no-store')
    r.headers.setdefault('X-Content-Type-Options', 'nosniff')
    return r


def logged(req: Request):
    u = store.session_user(req.cookies.get('caban'))
    if not u:
        raise stop(401, 'Нужно войти')
    return u


def host(u=Depends(logged)):
    if not u['admin']:
        raise stop(403, 'Это может только хозяин')
    return u


def reach(u, n):
    """Пространство n, если человеку туда можно: своё или командное."""
    if n == u['n']:
        return {**u, 'who': u['name'], 'boss': True, 'me': u['n']}
    t = store.user(n)
    if t and t.get('team') and u['n'] in t['members']:
        return {**t, 'who': u['name'], 'boss': t['owner'] == u['n'], 'me': u['n']}


def space(req: Request, u=Depends(logged)):
    """Где человек сейчас работает: заголовок X-Space, без него личное пространство."""
    n = req.headers.get('x-space') or str(u['n'])
    s = reach(u, int(n)) if n.isdigit() and len(n) < 9 else None
    if not s:
        raise stop(403, 'Тебя больше нет в этой команде')
    return s


def boss(s=Depends(space)):
    if not s['boss']:
        raise stop(403, 'Подключения меняет владелец команды')
    return s


def at_task(id: str, u=Depends(logged)):
    """Пространство задачи. Чужая задача выглядит так же, как несуществующая."""
    t = store.task(id)
    s = reach(u, t['n']) if t else None
    if not s:
        raise stop(404, 'Такой задачи нет')
    return s


Me, Host, Space, Boss, Task = (Depends(f) for f in (logged, host, space, boss, at_task))


def mine(u, id):
    t = store.task(id)
    if not t or t['n'] != u['n']:
        raise stop(404, 'Такой задачи нет')
    return t


def bg(coro):
    j = asyncio.create_task(coro)
    jobs.add(j)
    j.add_done_callback(jobs.discard)


# Вход
class Join(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    mail: str = Field(max_length=200, pattern=r'^\S+@\S+\.\S+$')
    password: str = Field(min_length=8, max_length=200)
    code: str = Field('', max_length=100)
    agree: str = Field('', max_length=20)


class Enter(BaseModel):
    mail: str = Field(max_length=200)
    password: str = Field(max_length=200)


class Change(BaseModel):
    old: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


def attempt(req, ok, text):
    ip = req.headers.get('x-real-ip') or (req.client.host if req.client else '')
    if not store.throttle(ip):
        raise stop(429, 'Слишком много попыток. Подожди 15 минут.')
    if not ok():
        store.failed(ip)
        raise stop(403, text)


def agreed(n, what='rules'):
    return any(a['what'] == what and a['version'] == RULES for a in store.user(n).get('agreed', []))


def accept(n, what):
    """Записывает, кто, когда и с какой версией правил согласился. Старые записи остаются."""
    if not agreed(n, what):
        store.set_user(n, agreed=store.user(n).get('agreed', []) + [{'what': what, 'version': RULES, 'at': int(time.time())}])


def ruled(u, model=''):
    if not agreed(u['me']):
        raise stop(403, 'Сначала прими правила. Обнови страницу, и появится окно.')
    if model == FREE and not agreed(u['me'], 'aliberated'):
        raise stop(403, 'Сначала включи Aliberated переключателем и прими правила режима')


def welcome(u):
    r = JSONResponse(profile(u))
    r.set_cookie('caban', store.session_new(u['n']), max_age=4 * store.WEEK, httponly=True, secure=store.SECURE, samesite='lax', path='/')
    return r


def profile(u):
    """Человек и пространство, в котором он сейчас. Принимает и то и другое."""
    s = u if 'who' in u else reach(u, u['n'])
    me = store.user(s['me'])
    return {'name': me['name'], 'mail': me['mail'], 'admin': me['admin'], 'agreed': {k: agreed(me['n'], k) for k in ('rules', 'aliberated')},
            'space': s['n'], 'team': s['name'] if s.get('team') else None, 'boss': s['boss'],
            'teams': [{'n': t['n'], 'name': t['name']} for t in store.teams(me['n'])],
            'github': s['github']['login'] if s['github'] else None, 'repos': s.get('repos', []),
            'keys': [{'id': k['id'], 'tail': k['value'][-4:], 'models': k['models']} for k in s['keys']],
            'compact': s.get('compact', gate.USUAL), 'expires': boxes.expires(s), 'gone': bool(s.get('gone'))}


def fresh(s, **new):
    """Меняет пространство и возвращает новый профиль."""
    store.set_user(s['n'], **new)
    return profile(reach(store.user(s['me']), s['n']))


@app.post('/api/keep')
def keep(u=Space):
    """«Не удалять»: отсчёт начинается заново. Этим же запросом убирается сообщение об уже удалённой песочнице."""
    return fresh(u, used=time.time(), gone=False)


@app.get('/api/hello')
def hello():
    return {'first': not store.users()}


@app.post('/api/join')
async def join(b: Join, req: Request):
    """Первый входит без кода и становится хозяином. Дальше нужен чей-нибудь одноразовый код."""
    if b.agree != RULES:
        raise stop(400, 'Нужно согласие с правилами. Если галочка стоит, обнови страницу.')
    first = not store.users()
    host = None if first else store.inviter(b.code)
    if not first:
        attempt(req, lambda: bool(host), 'Код не подошёл или его уже использовали')
    if store.by_mail(b.mail):
        raise stop(409, 'С этой почтой уже есть аккаунт')
    if len(store.spaces()) >= PEOPLE:
        raise stop(409, 'Мест больше нет')
    u = store.add_user(b.mail, name=b.name.strip(), hash=store.hashed(b.password), admin=first)
    accept(u['n'], 'rules')
    if host:
        store.spend(host['n'], b.code, u['name'])
    return welcome(store.user(u['n']))


class Consent(BaseModel):
    what: str = Field(pattern='^(rules|aliberated)$')
    version: str = Field(max_length=20)


@app.post('/api/agree')
def agree(b: Consent, u=Space):
    if b.version != RULES:
        raise stop(409, 'Правила обновились. Обнови страницу и прочитай новые.')
    accept(u['me'], b.what)
    return profile(reach(store.user(u['me']), u['n']))


@app.post('/api/login')
async def login(b: Enter, req: Request):
    u = store.by_mail(b.mail)
    attempt(req, lambda: store.password_ok(u, b.password), 'Почта или пароль не подходят')
    if u['blocked']:
        raise stop(403, 'Хозяин закрыл этот аккаунт')
    return welcome(u)


@app.post('/api/logout')
async def logout(req: Request):
    store.session_drop(req.cookies.get('caban') or '-')
    r = JSONResponse({})
    r.delete_cookie('caban', path='/')
    return r


@app.post('/api/password')
async def password(b: Change, req: Request, u=Me):
    attempt(req, lambda: store.password_ok(u, b.old), 'Старый пароль не подходит')
    store.sessions_drop(u['n'])
    return welcome(store.set_user(u['n'], hash=store.hashed(b.new)))


@app.get('/api/me')
def whoami(req: Request, u=Me):
    n = req.headers.get('x-space') or ''
    return profile((reach(u, int(n)) if n.isdigit() and len(n) < 9 else None) or u)  # выгнали из команды: показываем личное


class Sure(BaseModel):
    password: str = Field(max_length=200)


async def erase(n):
    own = next((t for t in store.teams(n) if t['owner'] == n), None)
    if own:
        raise stop(409, f"Сначала нужно удалить команду «{own['name']}»: у неё нет другого владельца")
    for t in store.teams(n):
        store.set_user(t['n'], members=[m for m in t['members'] if m != n])
    store.drop_user(n)
    await boxes.wipe(n)


@app.post('/api/leave')
async def leave(b: Sure, req: Request, u=Me):
    """Человек удаляет себя вместе с задачами, ключами и диском песочницы."""
    if u['admin']:
        raise stop(400, 'Хозяина удалить нельзя')
    attempt(req, lambda: store.password_ok(u, b.password), 'Пароль не подходит')
    await erase(u['n'])
    return {}


@app.get('/api/codes')
def codes(u=Me):
    return store.codes(u)


# Люди: видит только хозяин. Чужие задачи и ключи он не видит.
@app.get('/api/people')
def people(u=Host):
    return {'people': [{'n': x['n'], 'name': x['name'], 'mail': x['mail'], 'admin': x['admin'], 'blocked': x['blocked'],
                                                  'tasks': len(store.tasks(x['n'])), 'awake': bool(boxes.awake(x['n']))} for x in store.users()]}


@app.post('/api/people/{n}/{act}')
async def person(n: int, act: str, u=Host):
    x = store.user(n)
    if not x or x['admin'] or x.get('team'):
        raise stop(404, 'Такого человека нет')
    if act == 'block':
        store.set_user(n, blocked=True)
        store.sessions_drop(n)
        if n in boxes.live:
            await boxes.sleep(boxes.live[n])
    elif act == 'unblock':
        store.set_user(n, blocked=False)
    elif act == 'delete':
        await erase(n)
    else:
        raise stop(404, 'Нет такого действия')
    return people(u)


# Команды: общие задачи, ключи и песочница. Подключениями и составом управляет владелец.
class Named(BaseModel):
    name: str = Field(min_length=1, max_length=40)


class Code(BaseModel):
    code: str = Field(max_length=100)


def enter_team(t, u):
    if u['n'] not in t['members']:
        if len(t['members']) >= 20:
            raise stop(409, 'В команде уже двадцать человек')
        store.set_user(t['n'], members=t['members'] + [u['n']])


def crew(s):
    if not s.get('team'):
        raise stop(404, 'Это личное пространство')
    t = store.user(s['n'])
    people = [store.user(n) for n in t['members']]
    return {'name': t['name'], 'boss': s['boss'], 'invite': t['invite'] if s['boss'] else None,
            'people': [{'n': p['n'], 'name': p['name'], 'mail': p['mail'], 'owner': p['n'] == t['owner'], 'me': p['n'] == s['me']} for p in people]}


@app.post('/api/teams')
def new_team(b: Named, u=Me):
    if not b.name.strip():
        raise stop(400, 'Как назовём команду?')
    if sum(t['owner'] == u['n'] for t in store.teams(u['n'])) >= 3:
        raise stop(409, 'Можно создать не больше трёх команд')
    if len(store.spaces()) >= PEOPLE:
        raise stop(409, 'На сервере больше нет места')
    return profile(reach(u, store.add_team(b.name.strip(), u['n'])['n']))


@app.post('/api/teams/join')
async def join_team(b: Code, req: Request, u=Me):
    t = store.team_by_invite(b.code.strip())
    attempt(req, lambda: bool(t), 'Ссылка больше не работает. Попроси новую.')
    enter_team(t, u)
    return profile(reach(u, t['n']))


@app.get('/api/team')
def team(s=Space):
    return crew(s)


@app.post('/api/team/{act}')
async def team_act(act: str, s=Space, member: int = 0):
    crew(s)
    t = store.user(s['n'])
    if act == 'leave' and not s['boss']:
        store.set_user(t['n'], members=[m for m in t['members'] if m != s['me']])
        return profile(store.user(s['me']))
    if not s['boss']:
        raise stop(403, 'Это может только владелец команды')
    if act == 'invite':
        store.set_user(t['n'], invite=secrets.token_hex(8))
    elif act == 'kick' and member != t['owner']:
        # Вместе с человеком меняем ссылку, иначе он вернётся по старой.
        store.set_user(t['n'], members=[m for m in t['members'] if m != member], invite=secrets.token_hex(8))
    elif act == 'delete':
        store.drop_user(t['n'])
        await boxes.wipe(t['n'])
        return profile(store.user(s['me']))
    else:
        raise stop(404, 'Нет такого действия')
    return crew(s)


# Ключи
class Secret(BaseModel):
    value: str = Field(max_length=500)


async def gateway(key):
    try:
        r = await web.get(f'{store.MODELS}/v1/models', headers={'Authorization': f'Bearer {key}'})
    except httpx.HTTPError:
        raise stop(502, 'CabanLabs не отвечает. Попробуй ещё раз.')
    if r.status_code in (401, 403):
        raise stop(400, 'CabanLabs не принял этот ключ')
    if r.status_code != 200:
        raise stop(502, f'CabanLabs вернул ошибку {r.status_code}')
    skip = re.compile(r'embed|image|tts|whisper|dall|rerank|moderation|audio|video|sora|review', re.I)
    return sorted({m['id'] for m in r.json().get('data') or [] if not skip.search(m['id'])})


MAX_KEYS = 10
_fresh = {}


def union(u):
    return sorted({m for k in u['keys'] for m in k['models']})


def with_models(u):
    return {**profile(reach(store.user(u['me']), u['n'])), 'models': union(store.user(u['n']))}


@app.post('/api/keys')
async def add_key(b: Secret, u=Boss):
    """Ключ CabanLabs видит модели только своей группы, поэтому ключей может быть несколько."""
    v = b.value.strip()
    if not v or not v.isascii():
        raise stop(400, 'Это не похоже на ключ')
    if any(k['value'] == v for k in u['keys']):
        raise stop(400, 'Этот ключ уже подключён')
    if len(u['keys']) >= MAX_KEYS:
        raise stop(400, f'Можно подключить не больше {MAX_KEYS} ключей')
    models = await gateway(v)
    if not models:
        raise stop(400, 'Ключ принят, но моделей для него нет. Проверь его группу.')
    keys = store.user(u['n'])['keys']
    store.set_user(u['n'], keys=keys + [{'id': secrets.token_hex(4), 'value': v, 'models': models}])
    return with_models(u)


@app.delete('/api/keys/{id}')
async def drop_key(id: str, u=Boss):
    store.set_user(u['n'], keys=[k for k in u['keys'] if k['id'] != id])
    return with_models(u)


@app.get('/api/models')
async def models(u=Space):
    """Списки обновляем раз в минуту. Если CabanLabs молчит, остаются прежние."""
    if time.time() - _fresh.get(u['n'], 0) > 60:
        _fresh[u['n']] = time.time()
        for k in u['keys']:
            try:
                new = await gateway(k['value'])
            except HTTPException:
                continue
            u = store.set_user(u['n'], keys=[{**x, 'models': new} if x['id'] == k['id'] else x for x in store.user(u['n'])['keys']])
    return union(u)


async def github(method, path, token, **kw):
    try:
        r = await web.request(method, 'https://api.github.com' + path, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/vnd.github+json'}, **kw)
    except httpx.HTTPError:
        raise stop(502, 'GitHub не отвечает. Попробуй ещё раз.')
    if r.status_code == 401:
        raise stop(400, 'GitHub не принял этот токен')
    return r


# Вход в GitHub идёт через gh в песочнице человека: он выдаёт одноразовый код, человек вводит его на github.com.
signing = {}  # номер пространства → {'code', 'state', 'error', 'job'}
CODE_URL = 'https://github.com/login/device'


async def awake_box(n):
    try:
        return await boxes.wake(n)
    except Trouble as e:
        raise stop(503, str(e))


async def watch_login(n, b, s):
    b.busy += 1  # пока ждём человека, песочницу не усыпляем
    try:
        for _ in range(300):  # код GitHub живёт 15 минут
            await asyncio.sleep(3)
            code, out, _ = await engine.sh(n, 'gh auth token -h github.com', timeout=20)
            if code == 0 and out.strip():
                token = out.strip()
                r = await github('GET', '/user', token)
                if r.status_code != 200:
                    break
                await engine.sh(n, 'gh auth setup-git -h github.com', timeout=30)
                store.set_user(n, github={'token': token, 'login': r.json()['login'], 'via': 'gh'})
                s['state'] = 'done'
                return
        s.update(state='failed', error='Код не подтвердили. Начни вход заново.')
    except Exception as e:
        print('login', repr(e), flush=True)
        s.update(state='failed', error='Вход прервался. Начни заново.')
    finally:
        b.busy -= 1
        await engine.sh(n, ('' if s['state'] == 'done' else 'pkill -x gh; ') + 'rm -f /tmp/gh-login.log', timeout=20)


@app.post('/api/github/login')
async def github_login(u=Boss):
    n = u['n']
    s = signing.get(n)
    if s and s['state'] == 'waiting':
        return {'state': 'waiting', 'code': s['code'], 'url': CODE_URL}
    b = await awake_box(n)
    code, out, err = await engine.sh(n, 'command -v gh >/dev/null || exit 9; pkill -x gh; rm -f /tmp/gh-login.log; '
                                        'BROWSER=true setsid nohup gh auth login -h github.com -p https --web -s workflow </dev/null >/tmp/gh-login.log 2>&1 & '
                                        'for i in $(seq 40); do grep -q "one-time code" /tmp/gh-login.log 2>/dev/null && break; sleep 0.5; done; cat /tmp/gh-login.log', timeout=40)
    m = re.search(r'one-time code: ([A-Z0-9]{4}-[A-Z0-9]{4})', out)
    if not m:
        print('login', code, out[-300:], err[-300:], flush=True)
        raise stop(502, 'GitHub не выдал код. Попробуй ещё раз.')
    s = signing[n] = {'code': m[1], 'state': 'waiting', 'error': None}
    s['job'] = bg(watch_login(n, b, s))
    return {'state': 'waiting', 'code': m[1], 'url': CODE_URL}


@app.get('/api/github/login')
async def github_login_state(u=Boss):
    s = signing.get(u['n']) or {'state': 'none', 'code': None, 'error': None}
    return {'state': s['state'], 'code': s['code'], 'url': CODE_URL, 'error': s['error'], 'me': fresh(u) if s['state'] == 'done' else None}


@app.put('/api/github')
async def set_github(b: Secret, u=Boss):
    """Только отключение: подключают через вход с кодом."""
    if b.value.strip():
        raise stop(400, 'Подключи GitHub кнопкой входа')
    if (u['github'] or {}).get('via') == 'gh':
        await awake_box(u['n'])  # иначе токен остался бы лежать в песочнице
        await engine.sh(u['n'], 'gh auth logout -h github.com 2>/dev/null; rm -rf "$HOME/.config/gh"', timeout=30)
    signing.pop(u['n'], None)
    return fresh(u, github=None)


# Постоянные репозитории: лежат в /work/repos и переживают чаты.
class Repo(BaseModel):
    repo: str = Field(max_length=200)


def repo_name(value):
    v = value.strip().removeprefix('https://github.com/').removesuffix('/').removesuffix('.git')
    if not re.fullmatch(r'[\w-][\w.-]*/[\w.-]+', v) or v.split('/')[1] in ('.', '..'):
        raise stop(400, 'Напиши репозиторий как владелец/название')
    return v


@app.post('/api/repos/mine')
async def add_repo(b: Repo, u=Boss):
    name, n = repo_name(b.repo), u['n']
    if (u['github'] or {}).get('via') != 'gh':
        raise stop(400, 'Сначала войди в GitHub')
    if name.lower() in (r.lower() for r in u.get('repos', [])):
        return profile(u)
    box = await awake_box(n)
    path = f'{store.WORK}/repos/{name}'
    box.busy += 1
    try:
        code, _, err = await engine.sh(n, f'test -d {engine.q(path)}/.git || {{ rm -rf {engine.q(path)} && gh repo clone {engine.q(name)} {engine.q(path)} -- -q; }}', timeout=600)
    finally:
        box.busy -= 1
    if code:
        print('repo', err[-500:], flush=True)
        await engine.sh(n, f'rm -rf {engine.q(path)}')
        raise stop(502, 'Не получилось скачать репозиторий. Проверь название, доступ и свободное место.')
    have = store.user(n).get('repos', [])
    return fresh(u, repos=[*have, name] if name not in have else have)


@app.delete('/api/repos/mine/{owner}/{repo}')
async def drop_repo(owner: str, repo: str, u=Boss):
    name, n = f'{owner}/{repo}', u['n']
    if name not in u.get('repos', []):
        raise stop(404, 'Такого репозитория в песочнице нет')
    await awake_box(n)
    await engine.sh(n, f'rm -rf {engine.q(f"{store.WORK}/repos/{repo_name(name)}")}')
    return fresh(u, repos=[r for r in store.user(n).get('repos', []) if r != name])


@app.get('/api/repos')
async def repos(u=Space):
    if not u['github']:
        return []
    r = await github('GET', '/user/repos', u['github']['token'], params={'sort': 'pushed', 'per_page': 100})
    return [{'name': x['full_name'], 'branch': x['default_branch'], 'private': x['private']} for x in r.json()] if r.status_code == 200 else []


# Задачи
class New(BaseModel):
    text: str = Field('', max_length=50_000)
    files: list[str] = Field([], max_length=10)
    model: str = Field(min_length=1, max_length=200)
    repo: str = Field('', max_length=200, pattern=r'^([\w.-]+/[\w.-]+)?$')
    plan: bool = False
    ask: str = Field('risky', pattern='^(risky|all|never)$')
    wishes: str = Field('', max_length=2000)


class Text(BaseModel):
    text: str = Field('', max_length=50_000)
    files: list[str] = Field([], max_length=10)


class Answer(BaseModel):
    ok: bool


BUSY = ('running', 'waiting_for_confirmation')
starting = set()  # задачи, которые прямо сейчас запускаются или продолжаются


def view(t, status, queue=()):
    s = t['state'] if t['state'] != 'ready' else status or 'lost'
    if t['id'] in starting and s != 'setup':
        s = 'waking'
    if t['job']:
        s = 'queued'
    return {k: t.get(k) for k in ('id', 'title', 'repo', 'branch', 'created', 'model', 'phase', 'pr', 'error', 'by', 'ask')} | {'status': s, 'place': queue.index(t['id']) + 1 if t['job'] and t['id'] in queue else None}


async def listed(n):
    """Список задач. Спящую песочницу не будит: показывает последнее известное состояние."""
    b = boxes.awake(n)
    st = {}
    if b:
        try:
            st = await engine.states(b, [t['convs'][-1] for t in store.tasks(n) if t['convs']])
        except Trouble:
            pass
    all = store.tasks(n)
    for t in all:
        s = t['convs'] and st.get(t['convs'][-1])
        if s and s != t.get('last'):
            t['last'] = s
            store.patch(t['id'], last=s)
    line = [t['id'] for t in waiting()]
    # Работать во сне задача не может: если песочницу перезапустили, она остановлена.
    return [view(t, 'paused' if t.get('last') == 'running' and not b else t.get('last'), line) for t in all]


# Очередь. Всё, что запускает агента, проходит через неё: новая задача, уточнение, одобренный план, продолжение.
bell = asyncio.Event()


def waiting():
    return sorted((t for t in store.tasks() if t['job']), key=lambda t: t['job']['at'])


def enqueue(id, kind, text='', who='', files=()):
    if len([t for t in waiting() if t['n'] == store.task(id)['n']]) >= 5:
        raise stop(409, 'В очереди уже пять твоих задач. Дождись хотя бы одной.')
    store.patch(id, job={'kind': kind, 'text': text, 'who': who, 'files': list(files), 'at': time.time()}, error=None)
    bell.set()


def sign(id, who):
    """Кто написал очередное сообщение: в команде это видно в ленте."""
    t = store.task(id)
    if t:
        store.patch(id, authors=t.get('authors', []) + [who])


async def perform(t, job):
    id = t['id']
    try:
        await boxes.wake(t['n'])
        if t.get('reask'):  # настройку поменяли, пока песочница спала
            await engine.reask(t)
            store.patch(id, reask=False)
        if job['kind'] == 'new':
            await launch(t)
        elif job['kind'] == 'say':
            await engine.say(t['n'], t['convs'][-1], (job['text'] + await files.deliver(t, job.get('files'))).strip())
            sign(id, job['who'])
        elif job['kind'] == 'run':
            sign(id, job['who'])
            await carry_out(t)
        else:
            await engine.call(t['n'], 'POST', f"/api/conversations/{t['convs'][-1]}/run")
        store.patch(id, last='running')
    except boxes.Full:
        store.patch(id, job=job, state='queued' if job['kind'] == 'new' else 'ready')  # место увели, время в очереди сохраняется
    except Exception as e:
        print('job', id, job['kind'], repr(e), flush=True)
        store.patch(id, error=str(e) if isinstance(e, Trouble) else 'Не получилось запустить задачу.', **({'state': 'failed'} if job['kind'] == 'new' else {}))
    finally:
        starting.discard(id)
        bell.set()


async def dispatch():
    """Строгая очередь: первого, кому не хватило места, никто не обгоняет. Лимит самого человека других не держит."""
    while True:
        try:
            await asyncio.wait_for(bell.wait(), 3)
        except TimeoutError:
            pass
        bell.clear()
        try:
            line = waiting()
            if not line:
                continue
            busy = {}
            for n in {*boxes.live, *(store.task(i)['n'] for i in starting if store.task(i))}:
                busy[n] = sum(t['status'] in ('setup', 'waking', 'running') for t in await listed(n))
            for t in line:
                n = t['n']
                if busy.get(n, 0) >= LIMIT:
                    continue
                if sum(busy.values()) >= TOTAL or not await boxes.place(n):
                    break
                now = store.task(t['id'])
                if not now or not now['job']:  # пока считали, её отменили
                    continue
                starting.add(t['id'])
                busy[n] = busy.get(n, 0) + 1
                bg(perform(store.patch(t['id'], job=None, **({'state': 'setup'} if now['job']['kind'] == 'new' else {})), now['job']))
                if not boxes.awake(n):
                    break  # новую песочницу поднимаем по одной
        except Exception as e:
            print('dispatch', repr(e), flush=True)


async def launch(t):
    base = await engine.prepare(t)
    store.patch(t['id'], base=base)
    if t.get('files'):
        t = store.patch(t['id'], prompt=(t['prompt'] + await files.deliver(t, t['files'])).strip(), files=[]) or t
    conv = await engine.converse(t, t['prompt'], plan=t['phase'] == 'plan')
    if not store.patch(t['id'], convs=[conv], state='ready'):  # задачу удалили, пока она готовилась
        await wipe(t | {'convs': [conv]})


async def carry_out(t):
    """План одобрен: начинаем разговор, у которого есть инструменты для правки."""
    past = [i for i in await engine.history(t['n'], t['convs'][-1], folder(t['id'])) if i.get('t') in ('say', 'user') and i.get('text')]
    plan = next((i['text'] for i in reversed(past) if i['t'] == 'say'), '')
    if not plan:
        raise Trouble('План ещё не готов.')
    asked = '\n\n'.join(i['text'] for i in past if i['t'] == 'user')
    conv = await engine.converse(t, f'Задача:\n{asked}\n\nПользователь одобрил план:\n{plan}\n\nВыполни его.')
    store.patch(t['id'], convs=t['convs'] + [conv], phase='code')


@app.get('/api/tasks')
async def list_tasks(u=Space):
    return await listed(u['n'])


@app.post('/api/tasks')
async def new_task(b: New, u=Space):
    ruled(u, b.model)
    if not u['keys']:
        raise stop(400, 'Сначала добавь ключ CabanLabs в настройках')
    if b.model not in union(u):
        raise stop(400, 'Ни один из подключённых ключей не даёт этой модели')
    id = secrets.token_hex(5)
    prompt = b.text.strip()
    if not prompt and not b.files:
        raise stop(400, 'Опиши задачу')
    files.check(u['n'], b.files)
    t = {'id': id, 'n': u['n'], 'created': int(time.time() * 1000), 'title': prompt.split('\n')[0][:120] or 'Разбор файлов', 'prompt': prompt, 'files': b.files, 'model': b.model, 'repo': b.repo,
         'branch': f'caban/{id}' if b.repo else '', 'phase': 'plan' if b.plan else 'code', 'ask': b.ask, 'wishes': b.wishes.strip(),
         'state': 'queued', 'job': None, 'by': u['who'] if u.get('team') else None, 'authors': [u['who']], 'convs': [], 'base': None, 'pr': None, 'error': None}
    store.save(t)
    try:
        enqueue(id, 'new')
    except HTTPException:
        store.drop(id)
        raise
    return view(store.task(id), None)


def idle(u, id):
    t = mine(u, id)
    if t['state'] != 'ready':
        raise stop(409, 'Задача ещё не готова')
    if t['job'] or id in starting:
        raise stop(409, 'Прошлое действие ещё в очереди')
    return t


@app.post('/api/tasks/{id}/say')
async def say(id: str, b: Text, u=Task):
    ruled(u)
    t, box = idle(u, id), boxes.awake(u['n'])
    text = b.text.strip()
    if not text and not b.files:
        raise stop(400, 'Напиши что-нибудь')
    files.check(u['n'], b.files)
    if box and (await engine.states(box, [t['convs'][-1]]))[t['convs'][-1]] == 'running':
        await engine.say(u['n'], t['convs'][-1], (text + await files.deliver(t, b.files)).strip())
        sign(id, u['who'])  # агент уже работает, место занимать не нужно
    else:
        enqueue(id, 'say', text, u['who'], b.files)
    return {}


@app.post('/api/tasks/{id}/run')
async def run_plan(id: str, u=Task):
    ruled(u)
    if idle(u, id)['phase'] != 'plan':
        raise stop(409, 'У этой задачи нет плана на одобрении')
    enqueue(id, 'run', who=u['who'])
    return {}


@app.post('/api/tasks/{id}/answer')
async def answer(id: str, b: Answer, u=Task):
    conv = mine(u, id)['convs'][-1]
    await engine.call(u['n'], 'POST', f'/api/conversations/{conv}/events/respond_to_confirmation',
                      json={'accept': b.ok, 'reason': 'Пользователь запретил это действие. Найди другой путь или спроси.'})
    if not b.ok:  # после отказа движок ждёт, поэтому просим его продолжить без этой команды
        await asyncio.sleep(0.5)
        if (await engine.states(boxes.awake(u['n']), [conv]))[conv] in ('idle', 'paused'):
            await engine.call(u['n'], 'POST', f'/api/conversations/{conv}/run')
    return {}


@app.post('/api/tasks/{id}/{act}')
async def control(id: str, act: str, u=Task):
    t = mine(u, id)
    if act == 'pr':
        return await pull(t, u)
    if act == 'compact':
        return await compact(u, id)
    if act not in ('stop', 'resume'):
        raise stop(404, 'Нет такого действия')
    if act == 'resume':
        ruled(u)
        idle(u, id)
        enqueue(id, 'resume')
        return {}
    if t['job']:  # из очереди можно выйти
        store.patch(id, job=None, **({'state': 'failed', 'error': 'Отменена до запуска.'} if t['state'] == 'queued' else {}))
        return {}
    if not t['convs'] or not (box := boxes.awake(u['n'])):
        raise stop(409, 'Задача ещё готовится')
    await engine.call(u['n'], 'POST', f"/api/conversations/{t['convs'][-1]}/interrupt", box=box)
    return {}


async def compact(u, id):
    """/compact: движок пересказывает старую часть разговора, чтобы он занимал меньше памяти модели."""
    t = idle(u, id)
    b = await boxes.wake(u['n'])
    conv = t['convs'][-1]
    if (await engine.states(b, [conv]))[conv] in BUSY:
        raise stop(409, 'Дождись, пока агент закончит, и повтори /compact')
    try:
        await engine.call(u['n'], 'POST', f'/api/conversations/{conv}/condense', 600)
    except Trouble:
        raise stop(409, 'Сжать не получилось: возможно, разговор ещё слишком короткий')
    return {}


def autocompact(t):
    """Разговор перерос порог. Движок сожмёт его между шагами, работу агента это не прерывает."""
    async def go():
        try:
            if boxes.awake(t['n']):
                await engine.call(t['n'], 'POST', f"/api/conversations/{t['convs'][-1]}/condense", 600)
        except Trouble as e:
            print('autocompact', t['id'], e, flush=True)
        finally:
            gate.fresh.add(t['id'])
            gate.squeezing.discard(t['id'])
    if t['convs']:
        bg(go())
    else:
        gate.squeezing.discard(t['id'])


def zero(t):
    """После сжатия счётчик токенов в чате начинается заново: запоминаем, сколько было потрачено к этому моменту."""
    async def go():
        conv = t['convs'][-1]
        await asyncio.sleep(1.5)  # движок успеет учесть сам пересказ
        try:
            if boxes.awake(t['n']):
                n = engine.spent((await engine.call(t['n'], 'GET', f'/api/conversations/{conv}')).get('stats'))
                store.patch(t['id'], zero={'conv': conv, 'tokens': n})
                gate.tell(t, {'t': 'zero', 'tokens': n})
        except Trouble as e:
            print('zero', t['id'], e, flush=True)
    if t['convs']:
        bg(go())


gate.overgrown, gate.squeezed = autocompact, zero


class Limit(BaseModel):
    limit: int


@app.put('/api/compact')
def set_compact(b: Limit, u=Boss):
    if b.limit and not gate.LIMITS[0] <= b.limit <= gate.LIMITS[1]:
        raise stop(400, 'Порог может быть от 16 до 1000 тысяч токенов')
    return fresh(u, compact=b.limit)


async def wipe(t):
    for c in t['convs']:
        try:
            await engine.call(t['n'], 'DELETE', f'/api/conversations/{c}')
        except Trouble:
            pass
    if re.fullmatch(r'[0-9a-f]{10}', t['id']):
        await engine.sh(t['n'], f"rm -rf {q(folder(t['id']))}")


@app.delete('/api/tasks/{id}')
async def remove(id: str, u=Task):
    t = mine(u, id)
    try:
        await wipe(t)
    except Trouble as e:  # чат удаляем всегда, даже если песочницу сейчас не разбудить
        print('remove', id, e, flush=True)
    store.drop(id)
    return {}


class Edit(BaseModel):
    title: str | None = Field(None, max_length=120)
    model: str | None = Field(None, min_length=1, max_length=200)
    ask: str | None = Field(None, pattern='^(risky|all|never)$')


@app.patch('/api/tasks/{id}')
async def edit(id: str, b: Edit, u=Task):
    t = mine(u, id)
    if b.title is not None:
        if not b.title.strip():
            raise stop(400, 'Название не может быть пустым')
        t = store.patch(id, title=b.title.strip())
    if b.model and b.model != t['model']:  # подействует со следующего запроса к модели, даже если агент уже работает
        ruled(u, b.model)
        if b.model not in union(u):
            raise stop(400, 'Ни один из подключённых ключей не даёт этой модели')
        t = store.patch(id, model=b.model)
    if b.ask and b.ask != t['ask']:
        t = store.patch(id, ask=b.ask, reask=True)
        if boxes.awake(u['n']) and t['state'] == 'ready':
            await engine.reask(t)
            store.patch(id, reask=False)
    return {}


sse = lambda x: f'data: {json.dumps(x, ensure_ascii=False)}\n\n'


@app.get('/api/tasks/{id}/stream')
async def stream(id: str, u=Task):
    mine(u, id)
    root = folder(id)

    async def live():
        yield 'retry: 2000\n\n'
        while (t := store.task(id)) and t['state'] in ('queued', 'setup'):
            yield sse([{'t': 'reset'}, {'id': 'prompt', 't': 'user', 'text': t['prompt']}, {'t': 'status', 'status': t['state']}])
            await asyncio.sleep(1)
        if not t:
            return
        if t['state'] == 'failed':
            yield sse([{'t': 'reset'}, {'id': 'prompt', 't': 'user', 'text': t['prompt']}, {'id': 'e', 't': 'error', 'text': t['error']}, {'t': 'status', 'status': 'failed'}])
            await asyncio.sleep(3600)
            return
        n = u['n']
        try:
            if not boxes.awake(n):
                yield sse([{'t': 'status', 'status': 'waking'}])
                await boxes.wake(n)
        except Trouble as e:
            yield sse([{'t': 'reset'}, {'id': 'prompt', 't': 'user', 'text': t['prompt']}, {'id': 'busy', 't': 'error', 'text': str(e)}, {'t': 'status', 'status': 'asleep'}])
        while True:
            # Лента сама песочницу не держит и не будит: ждём, пока её разбудит действие человека.
            while not (b := boxes.awake(n)):
                await asyncio.sleep(2)
                yield ': ping\n\n'
            t = store.task(id)
            if not t:
                return
            try:
                past = []
                for c in t['convs'][:-1]:
                    past += [i for i in await engine.history(n, c, root) if i.get('t') not in ('status', 'usage')]
                seen, names = 0, lambda: (store.task(id) or t).get('authors', [])

                def named(batch):
                    nonlocal seen
                    for i in batch:
                        if i.get('t') == 'user':
                            i['by'] = (names() + [''] * (seen + 1))[seen] if u.get('team') else ''
                            seen += 1
                    return batch
                since = t.get('zero') or {}
                yield sse([{'t': 'reset'}, *named(past), *([{'t': 'zero', 'tokens': since['tokens']}] if since.get('conv') == t['convs'][-1] else [])])
                second = len(t['convs']) > 1
                async for batch in engine.follow(b, t['convs'][-1], root):
                    if batch is None:
                        yield ': ping\n\n'
                        continue
                    if second and (first := next((i for i in batch if i.get('t') == 'user'), None)):
                        first['text'], second = 'План одобрен, выполняй', False
                    yield sse(named(batch))
            except (Trouble, OSError, TimeoutError, engine.websockets.WebSocketException) as e:
                print('stream', id, repr(e), flush=True)
                await asyncio.sleep(2)
            yield sse([{'t': 'status', 'status': 'lost' if boxes.awake(n) else 'asleep'}])
    return StreamingResponse(live(), media_type='text/event-stream', headers={'X-Accel-Buffering': 'no'})


def ready(u, id):
    t = mine(u, id)
    if not t['base']:
        raise stop(409, 'Файлов пока нет')
    return t


@app.get('/api/tasks/{id}/file')
async def download(id: str, path: str, u=Task):
    """Один файл из папки задачи: то, что агент отдал в чате."""
    mine(u, id)
    root = folder(id)
    clean = posixpath.normpath('/' + path.removeprefix(root + '/')).lstrip('/')
    if not clean or clean == '.git' or clean.startswith('.git/') or len(clean) > 500:
        raise stop(404, 'Нет такого файла')
    b = await boxes.wake(u['n'])
    b.busy += 1  # пока идёт скачивание, песочницу не усыпляем
    try:
        r = await b.http.send(b.http.build_request('GET', '/api/file/download', params={'path': f'{root}/{clean}'}, timeout=120), stream=True)
    except (httpx.HTTPError, RuntimeError):
        b.busy -= 1
        raise stop(502, 'Песочница не отвечает')

    async def close():
        b.busy -= 1
        await r.aclose()
    if r.status_code != 200:
        await close()
        raise stop(404, 'Нет такого файла: агент мог его переместить или удалить')
    head = {'Content-Disposition': f"attachment; filename*=UTF-8''{quote(posixpath.basename(clean), safe='')}"}
    if 'content-length' in r.headers:
        head['Content-Length'] = r.headers['content-length']
    return StreamingResponse(r.aiter_bytes(), media_type='application/octet-stream', headers=head, background=BackgroundTask(close))


@app.get('/api/tasks/{id}/changes')
async def changes(id: str, u=Task):
    t = mine(u, id)
    if not t['base']:
        return {'files': []}
    files = await engine.changes(t)
    page = next((f['path'] for f in sorted(files, key=lambda f: (f['path'].count('/'), f['path'] != 'index.html')) if f['path'].endswith('.html') and f.get('note') != 'Файл удалён'), None)
    return {'files': files, 'page': f"/p/{id}.{store.sign('page:' + id)}/{page}" if page else None}


@app.get('/api/tasks/{id}/zip')
async def archive(id: str, u=Task):
    t = ready(u, id)
    f = f'/tmp/{secrets.token_hex(8)}.zip'
    code, _, err = await engine.sh(u['n'], f'git ls-files -co --exclude-standard -z | xargs -0 -r zip -q {f}', folder(id))
    if code and code != 123:
        raise stop(500, 'Не получилось собрать архив')
    try:
        r = await engine.call(u['n'], 'GET', '/api/file/download', 120, params={'path': f})
    except Trouble:
        raise stop(404, 'В папке пока нет файлов')
    finally:
        await engine.sh(u['n'], f'rm -f {f}')
    return Response(r.content, media_type='application/zip', headers={'Content-Disposition': f'attachment; filename="caban-{id}.zip"'})


@app.get('/p/{token}/{path:path}')
async def page(token: str, path: str):
    """Просмотр страницы, которую сделал агент. Она не наша, поэтому браузер держит её в отдельной песочнице без доступа к сайту."""
    id, _, mark = token.partition('.')
    t = store.task(id)
    if not t or not hmac.compare_digest(mark, store.sign('page:' + id)):
        raise stop(404, 'Нет такой страницы')
    clean = posixpath.normpath('/' + path).lstrip('/')
    if clean.startswith('.git/') or clean == '.git':
        raise stop(404, 'Нет такого файла')
    try:
        r = await (await boxes.wake(t['n'])).http.get('/api/file/download', params={'path': f'{folder(id)}/{clean}'})
    except (httpx.HTTPError, RuntimeError):
        raise stop(502, 'Песочница не отвечает')
    if r.status_code != 200:
        raise stop(404, 'Нет такого файла')
    kind = mimetypes.guess_type(clean)[0] or 'application/octet-stream'
    return Response(r.content, media_type=kind, headers={
        'Content-Security-Policy': 'sandbox allow-scripts allow-forms allow-modals', 'Access-Control-Allow-Origin': '*', 'Referrer-Policy': 'no-referrer'})


async def pull(t, u):
    if not u['github']:
        raise stop(400, 'Подключи GitHub в настройках')
    id, d, token = t['id'], folder(t['id']), u['github']['token']
    if not t['repo']:
        raise stop(400, 'У задачи нет репозитория')
    if not t['base'] or t['phase'] == 'plan':
        raise stop(409, 'Пока нечего отправлять')
    if (await engine.states(await boxes.wake(u['n']), [t['convs'][-1]]))[t['convs'][-1]] in BUSY:
        raise stop(409, 'Агент ещё работает. Дождись конца или останови его.')
    code, _, err = await engine.sh(u['n'], f"git add -A && (git diff --cached --quiet || git commit -q -m {q(t['title'])}) && test \"$(git rev-parse HEAD)\" != {q(t['base'])}", d)
    if code:
        raise stop(409, 'В задаче нет правок')
    gate.PUSH[id] = time.time() + 180
    try:
        url = f"{store.GATE}/git/{gate.token_for(id)}/{t['repo']}.git"
        code, _, err = await engine.sh(u['n'], f"git -c http.postBuffer=67108864 -c core.hooksPath=/dev/null push -q --force {q(url)} HEAD:refs/heads/{q(t['branch'])}", d, 170)
    finally:
        gate.PUSH.pop(id, None)
    if code:
        print('push', err[-500:], flush=True)
        raise stop(502, 'GitHub не принял ветку. Проверь, что у токена есть право Contents: write.')
    if t['pr']:
        return {'url': t['pr']}
    r = await github('GET', f"/repos/{t['repo']}", token)
    main = r.json().get('default_branch', 'main')
    r = await github('POST', f"/repos/{t['repo']}/pulls", token, json={'title': t['title'], 'head': t['branch'], 'base': main, 'body': f"{t['prompt'][:4000]}\n\nСделано в Caban Agent."})
    if r.status_code == 422 and 'already exists' in r.text:
        r = await github('GET', f"/repos/{t['repo']}/pulls", token, params={'head': f"{t['repo'].split('/')[0]}:{t['branch']}", 'state': 'open'})
        link = r.json()[0]['html_url']
    elif r.status_code == 201:
        link = r.json()['html_url']
    else:
        print('pr', r.status_code, r.text[:500], flush=True)
        raise stop(502, 'Ветка отправлена, но Pull Request не создался. Проверь право Pull requests: write.')
    store.patch(id, pr=link)
    return {'url': link}


@app.get('/api/health')
async def health():
    return {'ok': True}


@app.on_event('startup')
async def boot():
    await boxes.reset()
    bg(boxes.tend())
    bg(dispatch())
    # Подготовка не переживает перезапуск сервера: честно отмечаем такие задачи.
    for t in store.tasks():
        if t['state'] == 'setup':
            store.patch(t['id'], state='failed', error='Сервер перезапустился во время подготовки. Запусти задачу ещё раз.')


from . import files, storage  # подключаем до статики сайта, иначе она перехватит эти адреса
app.include_router(storage.router)
app.include_router(files.router)

DIST = Path(__file__).parent.parent / 'dist'
if DIST.exists():
    from fastapi.staticfiles import StaticFiles
    app.mount('/', StaticFiles(directory=DIST, html=True))
