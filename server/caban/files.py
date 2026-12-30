"""Файлы, которые человек прикрепляет к сообщению. Сначала лежат на сервере агента (песочница может спать
или ждать очереди), а когда до сообщения доходит дело, переезжают в папку чата uploads/."""
import posixpath
import re
import secrets
import shutil
import time

from fastapi import APIRouter, Request

from . import engine, store
from .app import Space, folder, q, stop

router = APIRouter()
ONE, ALL, DAY = 25 * 2 ** 20, 100 * 2 ** 20, 86400
ID = re.compile(r'[0-9a-f]{16}')
home = lambda n: store.DATA / 'uploads' / str(n)


def clean(name):
    name = re.sub(r'[\x00-\x1f\x7f\[\]]', '', (name or '').replace('\\', '/').rsplit('/', 1)[-1]).strip().lstrip('.')
    stem, ext = posixpath.splitext(name)
    return (stem[:100] + ext[:20]) or 'file'


def find(n, id):
    if ID.fullmatch(id) and (d := home(n) / id).is_dir():
        return next(d.iterdir(), None)


def check(n, ids):
    """Все прикреплённые файлы на месте."""
    if not all(find(n, i) for i in ids):
        raise stop(400, 'Прикреплённый файл потерялся. Прикрепи ещё раз.')
    return ids


@router.post('/api/uploads')
async def upload(req: Request, name: str, u=Space):
    n = u['n']
    d = home(n)
    d.mkdir(parents=True, exist_ok=True)
    waiting = {i for t in store.tasks(n) for i in ((t.get('job') or {}).get('files') or []) + (t.get('files') or [])}
    for old in d.iterdir():  # прикрепили и не отправили
        if old.name not in waiting and time.time() - old.stat().st_mtime > DAY:
            shutil.rmtree(old, ignore_errors=True)
    held = sum(f.stat().st_size for f in d.glob('*/*'))
    id = secrets.token_hex(8)
    (d / id).mkdir()
    path, size = d / id / clean(name), 0
    try:
        with path.open('wb') as out:
            async for part in req.stream():
                size += len(part)
                if size > ONE:
                    raise stop(413, 'Файл больше 25 МБ')
                if held + size > ALL:
                    raise stop(413, 'Слишком много неотправленных файлов. Подожди, пока уйдут прошлые.')
                out.write(part)
    except BaseException:
        shutil.rmtree(d / id, ignore_errors=True)
        raise
    return {'id': id, 'name': path.name, 'size': size}


async def deliver(t, ids):
    """Перекладывает файлы в папку чата и возвращает приписку к сообщению."""
    if not ids:
        return ''
    n, root = t['n'], folder(t['id'])
    code, out, _ = await engine.sh(n, 'mkdir -p uploads && { grep -qxF uploads/ .git/info/exclude 2>/dev/null || echo uploads/ >> .git/info/exclude; } && ls -A1 uploads', root)
    if code:
        raise engine.Trouble('Не получилось сохранить файлы. Возможно, кончилось место в хранилище.')
    taken, sent = set(out.split('\n')), []
    for id in ids:
        src = find(n, id)
        if not src:
            continue
        name, k = src.name, 1
        stem, ext = posixpath.splitext(name)
        while name in taken:
            k += 1
            name = f'{stem}-{k}{ext}'
        taken.add(name)
        await engine.call(n, 'POST', '/api/file/upload', 300, params={'path': f'{root}/uploads/{name}'}, files={'file': (name, src.read_bytes())})
        sent.append(name)
    for id in ids:
        shutil.rmtree(home(n) / id, ignore_errors=True)
    return '\n\nПрикреплённые файлы:\n' + '\n'.join(f'- uploads/{x}' for x in sent) if sent else ''
