"""Песочницы людей: кому какое место отдано, когда включить и когда усыпить."""
import asyncio
import hashlib
import hmac
import os
import time
from pathlib import Path

import httpx

from . import store

SLOTS = 3
IDLE = 600       # без дела десять минут, и песочница засыпает
REST, GRACE = 14 * 86400, 7 * 86400  # столько без дела до предупреждения и столько после него до удаления
LONGEST = 3600   # дольше часа подряд агент не работает: это защита от зацикленных задач
KEY = Path(os.environ.get('CABAN_BOX_KEY', '/etc/caban-agent/box.key'))


class Trouble(Exception):
    """Ошибка, текст которой можно показать человеку."""


class Full(Trouble):
    """Все места заняты: задача подождёт в очереди."""


class Box:
    def __init__(self, n, slot):
        self.n, self.slot, self.used, self.since, self.ready, self.busy = n, slot, time.time(), {}, False, 0
        self.key = hmac.new(KEY.read_bytes().strip(), f'engine:{n}'.encode(), hashlib.sha256).hexdigest()
        self.url = f'http://127.0.0.1:{8780 + slot}'
        self.http = httpx.AsyncClient(base_url=self.url, headers={'X-Session-API-Key': self.key}, timeout=httpx.Timeout(60, connect=5))

    unit = property(lambda self: f'caban-box@{self.n}-{self.slot}.service')


live = {}
lock = asyncio.Lock()


async def systemctl(verb, unit, check=True):
    p = await asyncio.create_subprocess_exec('systemctl', '--no-ask-password', verb, unit, stderr=asyncio.subprocess.PIPE)
    err = (await p.communicate())[1]
    if p.returncode and check:
        print('systemctl', verb, unit, err.decode()[-300:], flush=True)
        raise Trouble('Песочница не запустилась. Попробуй ещё раз через минуту.')


async def alive(b):
    try:
        return (await b.http.get('/ready', timeout=3)).status_code == 200
    except httpx.HTTPError:
        return False


async def running(b):
    """Сколько задач сейчас работает. Если песочница молчит, считаем, что работает: лучше не выключать зря."""
    try:
        r = await b.http.get('/api/conversations/search', params={'limit': 100}, timeout=10)
        r.raise_for_status()
        ids = {c['id'] for c in r.json()['items'] if c.get('execution_status') == 'running'}
    except (httpx.HTTPError, KeyError):
        return None
    now = time.time()
    b.since = {i: b.since.get(i, now) for i in ids}
    return ids


async def sleep(b):
    live.pop(b.n, None)
    b.ready = False
    await systemctl('stop', b.unit, check=False)
    await b.http.aclose()


async def spare():
    """Песочница, которую можно усыпить ради другого человека: давно без дела и ничего не выполняет."""
    for b in sorted(live.values(), key=lambda x: x.used):
        if b.ready and not b.busy and time.time() - b.used > 45 and await running(b) == set():
            return b


async def place(n):
    """Есть ли место для человека n прямо сейчас."""
    return n in live or len(live) < SLOTS or bool(await spare())


def touch(n):
    u = store.user(n)
    if u and (not u.get('box') or time.time() - u.get('used', 0) > 600):
        store.set_user(n, used=time.time(), box=True)


async def wake(n):
    """Включает песочницу человека, если она спит. Повторные вызовы ждут первый."""
    touch(n)
    b = live.get(n)
    if b and b.ready:
        b.used = time.time()
        return b
    async with lock:
        b = live.get(n)
        if b and b.ready:
            b.used = time.time()
            return b
        if len(live) >= SLOTS:
            old = await spare()
            if old:
                await sleep(old)
            else:
                raise Full('Сейчас все места заняты. Лента откроется, когда одно освободится: обнови страницу через пару минут.')
        slot = min({*range(1, SLOTS + 1)} - {x.slot for x in live.values()})
        b = live[n] = Box(n, slot)
        try:
            await systemctl('start', b.unit)
            for _ in range(90):
                if await alive(b):
                    break
                await asyncio.sleep(1)
            else:
                raise Trouble('Песочница не проснулась. Попробуй ещё раз через минуту.')
        except BaseException:
            await asyncio.shield(sleep(b))
            raise
        b.ready, b.used = True, time.time()
        return b


def awake(n):
    b = live.get(n)
    return b if b and b.ready else None


def expires(u):
    """Когда удалим песочницу. None, пока предупреждать рано. Песочница хозяина не удаляется."""
    if u['admin'] or not u.get('box') or time.time() - u['used'] < REST:
        return None
    return u['used'] + REST + GRACE


async def sweep():
    """Удаляет заброшенные песочницы вместе с задачами. Аккаунт и ключи остаются."""
    for u in store.spaces():
        end = expires(u)
        if end and time.time() > end:
            print('sweep', u['n'], flush=True)
            await wipe(u['n'])
            for t in store.tasks(u['n']):
                store.drop(t['id'])
            store.set_user(u['n'], box=False, gone=True, repos=[], **({'github': None} if (u.get('github') or {}).get('via') == 'gh' else {}))


async def tend():
    """Раз в полминуты: будит упавшие, усыпляет ненужные, останавливает бесконечные."""
    swept = 0
    while True:
        await asyncio.sleep(30)
        try:
            if time.time() - swept > 3600:
                swept = time.time()
                await sweep()
            for b in [x for x in live.values() if x.ready]:
                ids = await running(b)
                if ids is None:
                    b.lost = getattr(b, 'lost', 0) + 1
                    if b.lost >= 3:
                        await sleep(b)
                    continue
                b.lost = 0
                if ids:
                    b.used = time.time()
                    for i in ids:
                        if time.time() - b.since[i] > LONGEST:
                            await b.http.post(f'/api/conversations/{i}/interrupt')
                elif time.time() - b.used > IDLE and not b.busy:
                    await sleep(b)
        except Exception as e:
            print('tend', repr(e), flush=True)


async def reset():
    """После перезапуска сервера начинаем с чистого листа: старые песочницы останавливаем."""
    p = await asyncio.create_subprocess_exec('systemctl', 'list-units', '--plain', '--no-legend', '--state=active,activating', 'caban-box@*', stdout=asyncio.subprocess.PIPE)
    for line in (await p.communicate())[0].decode().splitlines():
        await systemctl('stop', line.split()[0], check=False)


async def wipe(n):
    if n in live:
        await sleep(live[n])
    await systemctl('start', f'caban-wipe@{n}.service', check=False)
