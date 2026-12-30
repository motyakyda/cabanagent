"""Хранилище песочницы: что занимает место, очистка и перенос в Google Drive."""
import asyncio
import base64
import json
import re
import secrets
import time
from pathlib import Path

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, Field

from . import app as site, engine, store
from .app import Boss, Host, folder, q, stop

router = APIRouter()
UPLOADER = (Path(__file__).parent / 'upload.py').read_bytes()
GOOGLE = 'https://oauth2.googleapis.com'
DRIVE = 'https://www.googleapis.com'
SCOPE = 'https://www.googleapis.com/auth/drive.file'  # видны только файлы, созданные самим Caban
jobs, signing = {}, {}  # номер пространства → состояние переноса и входа


def keys():
    """OAuth-клиент Google, общий для сайта. Его заводит и вписывает хозяин."""
    return next((u.get('gdrive_app') for u in store.users() if u['admin']), None)


async def google(method, url, **kw):
    try:
        return await site.web.request(method, url, **kw)
    except httpx.HTTPError:
        raise stop(502, 'Google не отвечает. Попробуй ещё раз.')


async def measure(n):
    # Каждую папку считаем отдельным du: за один запуск он не посчитал бы репозитории внутри уже учтённой repos.
    code, out, _ = await engine.sh(n, f'for p in {store.WORK}/* {store.WORK}/repos/*/* {store.WORK}/.engine "$HOME/.cache" "$HOME/.npm" /tmp; do du -s -B1 "$p" 2>/dev/null; done; '
                                      f'echo "@ $(df -B1 --output=used,size {store.WORK} | tail -1)"', timeout=90)
    sizes, disk = {}, (0, 0)
    for line in out.splitlines():
        if line.startswith('@ '):
            disk = tuple(int(x) for x in line[2:].split())
        elif '\t' in line:
            size, path = line.split('\t', 1)
            sizes[path] = int(size)
    if not disk[1]:
        raise stop(502, 'Не получилось посчитать место. Попробуй ещё раз.')
    return sizes, disk


@router.get('/api/storage')
async def storage(u=Boss):
    n = u['n']
    await site.awake_box(n)
    sizes, (used, total) = await measure(n)
    items = [{'key': f'chat:{t["id"]}', 'kind': 'chat', 'name': t['title'], 'size': sizes.get(folder(t['id']), 0)} for t in store.tasks(n)]
    items += [{'key': f'repo:{r}', 'kind': 'repo', 'name': r, 'size': sizes.get(f'{store.WORK}/repos/{r}', 0)} for r in store.user(n).get('repos', [])]
    cache = sum(v for p, v in sizes.items() if p == '/tmp' or p.endswith(('/.cache', '/.npm')))
    items = [{'key': 'cache', 'kind': 'cache', 'name': 'Кэш и временные файлы', 'size': cache}] + sorted(items, key=lambda i: -i['size'])
    job = jobs.get(n)
    return {'used': used, 'total': total, 'history': sizes.get(f'{store.WORK}/.engine', 0), 'items': items,
            'drive': {'ready': bool(keys()), 'connected': bool(store.user(n).get('gdrive'))},
            'job': job and {k: job[k] for k in ('state', 'error', 'file')}}


class Clean(BaseModel):
    keys: list[str] = Field(min_length=1, max_length=500)
    drive: bool = False


async def calm(n):
    """Пока агент работает или действие стоит в очереди, файлы не трогаем."""
    tasks = store.tasks(n)
    if any(t['job'] or t['state'] in ('queued', 'setup') or t['id'] in site.starting for t in tasks):
        raise stop(409, 'Идёт задача. Дождись конца или останови её.')
    b = await site.awake_box(n)
    last = [t['convs'][-1] for t in tasks if t['convs']]
    if last and any(s in site.BUSY for s in (await engine.states(b, last)).values()):
        raise stop(409, 'Идёт задача. Дождись конца или останови её.')
    return b


def paths(n, picked):
    """Ключи из списка → (что это, что лежит в /work, как назвать в архиве). Чужое и выдуманное не проходит."""
    have = {t['id']: t for t in store.tasks(n)}
    out = []
    for key in dict.fromkeys(picked):
        kind, _, name = key.partition(':')
        if kind == 'chat' and name in have and re.fullmatch(r'[0-9a-f]{10}', name):
            title = ' '.join(re.sub(r'[^\w -]', ' ', have[name]['title']).split())[:50]
            out.append((kind, name, name, f'{title} {name}'.strip()))
        elif kind == 'repo' and name in store.user(n).get('repos', []):
            out.append((kind, name, f'repos/{site.repo_name(name)}', None))
        elif key == 'cache':
            out.append(('cache', '', None, None))
        else:
            raise stop(404, 'Такого в песочнице нет. Обнови список.')
    return out


async def remove(n, items):
    for kind, name, path, _ in items:
        if kind == 'cache':
            await engine.sh(n, 'rm -rf "$HOME/.cache" "$HOME/.npm"; find /tmp -mindepth 1 -delete', timeout=300)
        elif kind == 'repo':
            await engine.sh(n, f'rm -rf {q(f"{store.WORK}/{path}")}', timeout=300)
            store.set_user(n, repos=[r for r in store.user(n).get('repos', []) if r != name])
        else:
            # Переписка остаётся, а вместо файлов появляется пустая папка: чатом можно пользоваться дальше.
            d = q(folder(name))
            code, out, _ = await engine.sh(n, f'test -d {d} || exit 0; rm -rf {d} && mkdir -p {d} && cd {d} && git init -q && git commit -q --allow-empty -m Cleared && git rev-parse HEAD', timeout=300)
            if not code and out.strip():
                store.patch(name, base=out.strip(), repo='', branch='')


async def token(n):
    k, mine = keys(), store.user(n).get('gdrive')
    if not k or not mine:
        raise stop(400, 'Сначала подключи Google Drive')
    r = await google('POST', f'{GOOGLE}/token', data={'client_id': k['id'], 'client_secret': k['secret'], 'refresh_token': mine['refresh'], 'grant_type': 'refresh_token'})
    if r.status_code != 200:
        store.set_user(n, gdrive=None)
        raise stop(400, 'Google Drive отключился. Подключи его заново.')
    return r.json()['access_token']


async def move(n, b, job, items):
    """Архив уходит из песочницы прямо в Drive. Удаляем только то, что Google принял целиком."""
    b.busy += 1
    try:
        access = await token(n)
        r = await google('POST', f'{DRIVE}/upload/drive/v3/files', params={'uploadType': 'resumable'},
                         headers={'Authorization': f'Bearer {access}', 'X-Upload-Content-Type': 'application/gzip'}, json={'name': job['file'], 'mimeType': 'application/gzip'})
        url = r.headers.get('location')
        if r.status_code != 200 or not url:
            raise engine.Trouble('Google Drive не принял файл. Проверь, что в проекте включён Drive API.')
        names = ' '.join(f"--transform {q(f's,^{path},{title},')}" for kind, _, path, title in items if title)
        script = (f'cd {q(str(store.WORK))} && tar czf - {names} -- {" ".join(q(p) for _, _, p, _ in items if p)} | python3 /dev/shm/upload.py {q(url)} > /dev/shm/up.out 2> /dev/shm/up.err; '
                  'echo "${PIPESTATUS[0]} ${PIPESTATUS[1]}" > /dev/shm/up.rc')
        await engine.sh(n, f'rm -f /dev/shm/up.*; echo {base64.b64encode(UPLOADER).decode()} | base64 -d > /dev/shm/upload.py && '
                           f'echo {base64.b64encode(script.encode()).decode()} | base64 -d > /dev/shm/up.sh && (setsid nohup bash /dev/shm/up.sh >/dev/null 2>&1 &)', timeout=30)
        for _ in range(1200):  # до часа
            await asyncio.sleep(3)
            _, rc, _ = await engine.sh(n, 'cat /dev/shm/up.rc 2>/dev/null', timeout=20)
            if rc.strip():
                break
        else:
            raise engine.Trouble('Перенос занял больше часа и остановлен. Ничего не удалено.')
        _, out, _ = await engine.sh(n, 'cat /dev/shm/up.out', timeout=20)
        if rc.split() != ['0', '0']:
            _, err, _ = await engine.sh(n, 'tail -c 400 /dev/shm/up.err', timeout=20)
            print('drive', n, rc.strip(), err, flush=True)
            raise engine.Trouble('Не получилось загрузить архив. Ничего не удалено.')
        sent = json.loads(out)
        r = await google('GET', f'{DRIVE}/drive/v3/files/{sent["id"]}', params={'fields': 'md5Checksum,size'}, headers={'Authorization': f'Bearer {await token(n)}'})
        got = r.json() if r.status_code == 200 else {}
        if got.get('md5Checksum') != sent['md5'] or int(got.get('size', -1)) != sent['size']:
            raise engine.Trouble('Архив в Drive не совпал с отправленным. Ничего не удалено.')
        await remove(n, items)
        job['state'] = 'done'
    except Exception as e:
        print('drive', n, repr(e), flush=True)
        job.update(state='failed', error=str(getattr(e, 'detail', e)) if isinstance(e, (engine.Trouble, site.HTTPException)) else 'Перенос прервался. Ничего не удалено.')
    finally:
        b.busy -= 1
        await engine.sh(n, 'rm -f /dev/shm/up*', timeout=20)


@router.post('/api/storage/clean')
async def clean(c: Clean, u=Boss):
    n = u['n']
    if (jobs.get(n) or {}).get('state') == 'running':
        raise stop(409, 'Перенос в Drive ещё идёт')
    b = await calm(n)
    items = paths(n, c.keys)
    if not c.drive:
        await remove(n, items)
        return {}
    items = [i for i in items if i[2]]  # кэш в Drive не отправляем
    if not items:
        raise stop(400, 'Выбери чаты или репозитории')
    await token(n)
    job = jobs[n] = {'state': 'running', 'error': None, 'file': time.strftime('caban-%Y-%m-%d-%H%M.tar.gz')}
    job['task'] = site.bg(move(n, b, job, items))
    return {}


# Подключение Google Drive: такой же вход по коду, как у GitHub.
class App(BaseModel):
    id: str = Field(max_length=200)
    secret: str = Field(max_length=200)


@router.put('/api/drive/app')
def set_app(a: App, u=Host):
    i, s = a.id.strip(), a.secret.strip()
    if i and not (i.endswith('.apps.googleusercontent.com') and s):
        raise stop(400, 'Нужны Client ID (оканчивается на .apps.googleusercontent.com) и Client secret')
    store.set_user(u['n'], gdrive_app={'id': i, 'secret': s} if i else None)
    return {'ready': bool(i)}


async def watch(n, k, device, every, until, s):
    while time.time() < until:
        await asyncio.sleep(every)
        try:
            r = await google('POST', f'{GOOGLE}/token', data={'client_id': k['id'], 'client_secret': k['secret'], 'device_code': device, 'grant_type': 'urn:ietf:params:oauth:grant-type:device_code'})
            d = r.json()
        except Exception as e:
            print('drive login', repr(e), flush=True)
            continue
        if r.status_code == 200 and d.get('refresh_token'):
            store.set_user(n, gdrive={'refresh': d['refresh_token']})
            s['state'] = 'done'
            return
        if d.get('error') == 'slow_down':
            every += 5
        elif d.get('error') != 'authorization_pending':
            break
    s.update(state='failed', error='Вход не подтвердили. Начни заново.')


@router.post('/api/drive/login')
async def login(u=Boss):
    k, n = keys(), u['n']
    if not k:
        raise stop(400, 'Google Drive ещё не настроен хозяином сайта')
    s = signing.get(n)
    if s and s['state'] == 'waiting':
        return {f: s[f] for f in ('state', 'code', 'url')}
    r = await google('POST', f'{GOOGLE}/device/code', data={'client_id': k['id'], 'scope': SCOPE})
    d = r.json()
    if r.status_code != 200:
        print('drive code', r.status_code, r.text[:200], flush=True)
        raise stop(502, 'Google не выдал код. Проверь Client ID и что тип клиента «TVs and Limited Input devices».')
    s = signing[n] = {'state': 'waiting', 'code': d['user_code'], 'url': d['verification_url'], 'error': None}
    s['task'] = site.bg(watch(n, k, d['device_code'], d.get('interval', 5), time.time() + d.get('expires_in', 900), s))
    return {f: s[f] for f in ('state', 'code', 'url')}


@router.get('/api/drive/login')
def login_state(u=Boss):
    s = signing.get(u['n']) or {'state': 'none', 'error': None}
    return {'state': s['state'], 'error': s['error']}


@router.delete('/api/drive')
async def logout(u=Boss):
    mine = u.get('gdrive')
    if mine:
        try:
            await site.web.post(f'{GOOGLE}/revoke', data={'token': mine['refresh']})
        except httpx.HTTPError:
            pass
    store.set_user(u['n'], gdrive=None)
    signing.pop(u['n'], None)
    return {}


# Профили браузера: у каждого свои куки и входы на сайтах. Лежат на диске песочницы, выбранный записан в файле active.
def profiles(n):
    u = store.user(n)
    have = u.get('browsers') or [{'id': 'main', 'name': 'Основной'}]
    now = u.get('browser')
    return have, now if any(p['id'] == now for p in have) else have[0]['id']


def listing(n):
    have, now = profiles(n)
    return {'profiles': have, 'active': now}


class Profile(BaseModel):
    name: str = Field(max_length=40)


@router.get('/api/browser')
def browsers(u=Boss):
    return listing(u['n'])


@router.post('/api/browser')
async def add_profile(p: Profile, u=Boss):
    n, name = u['n'], p.name.strip()
    have, _ = profiles(n)
    if not name:
        raise stop(400, 'Дай профилю название')
    if len(have) >= 10:
        raise stop(400, 'Не больше 10 профилей')
    new = {'id': secrets.token_hex(4), 'name': name}
    store.set_user(n, browsers=[*have, new], browser=new['id'])
    return listing(n)


def known(n, id):
    if not any(p['id'] == id for p in profiles(n)[0]):
        raise stop(404, 'Такого профиля нет')
    return id


@router.put('/api/browser/{id}')
def select_profile(id: str, u=Boss):
    store.set_user(u['n'], browser=known(u['n'], id))
    return listing(u['n'])


@router.delete('/api/browser/{id}')
async def drop_profile(id: str, keep: bool = False, u=Boss):
    """keep: только забыть входы и кэш, сам профиль оставить."""
    n = u['n']
    known(n, id)
    have, now = profiles(n)
    if not keep and len(have) == 1:
        raise stop(400, 'Это единственный профиль: его можно только очистить')
    await calm(n)
    await engine.sh(n, f'rm -rf "$HOME/.config/caban-browser/{id}"', timeout=120)
    if not keep:
        have = [p for p in have if p['id'] != id]
        store.set_user(n, browsers=have, browser=now if now != id else have[0]['id'])
    return listing(n)
