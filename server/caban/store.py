"""Настройки, база и вход."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from pathlib import Path

DATA = Path(os.environ.get('CABAN_DATA', 'data'))
GATE = 'http://gate:8772'  # шлюз, каким его видит песочница: имя ведёт на адрес её сети
MODELS = os.environ.get('CABAN_MODELS_URL', 'https://newapi.cabanlabs.com').rstrip('/')
WORK = os.environ.get('CABAN_WORK', '/work').rstrip('/')
SECURE = os.environ.get('CABAN_HTTPS', '1') == '1'
WEEK = 7 * 86400

DATA.mkdir(parents=True, exist_ok=True)
os.umask(0o077)
db = sqlite3.connect(DATA / 'caban.db', isolation_level=None, check_same_thread=False)
db.row_factory = sqlite3.Row
db.executescript('''
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(n INTEGER PRIMARY KEY AUTOINCREMENT, mail TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, n INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, n INTEGER NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
''')


def get(k, default=None):
    r = db.execute('SELECT v FROM kv WHERE k=?', (k,)).fetchone()
    return json.loads(r['v']) if r else default


def put(k, v):
    if v is None:
        db.execute('DELETE FROM kv WHERE k=?', (k,))
    else:
        db.execute('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', (k, json.dumps(v)))


def once(k, make):
    v = get(k)
    if v is None:
        v = make()
        put(k, v)
    return v


SECRET = once('secret', lambda: secrets.token_hex(32)).encode()
sign = lambda text: hmac.new(SECRET, text.encode(), hashlib.sha256).hexdigest()[:32]


# Задачи
def task(id):
    r = db.execute('SELECT data FROM tasks WHERE id=?', (id,)).fetchone()
    return json.loads(r['data']) if r else None


def tasks(n=None):
    return [json.loads(r['data']) for r in db.execute('SELECT data FROM tasks WHERE ? IS NULL OR n=? ORDER BY created DESC', (n, n))]


def save(t):
    db.execute('INSERT INTO tasks VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', (t['id'], t['n'], t['created'], json.dumps(t)))


def patch(id, **new):
    """Меняет только названные поля: параллельные запросы не затирают друг друга."""
    t = task(id)
    if t:
        t.update(new)
        save(t)
    return t


def drop(id):
    db.execute('DELETE FROM tasks WHERE id=?', (id,))


# Вход
def hashed(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt + ':' + hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=1, maxmem=2**26).hex()


# Люди. Первый становится хозяином: он раздаёт приглашения и может закрыть доступ.
def user(n):
    r = db.execute('SELECT n, mail, data FROM users WHERE n=?', (n,)).fetchone()
    return {'n': r['n'], 'mail': r['mail'], **json.loads(r['data'])} if r else None


# Команда лежит в той же таблице, что и люди: у неё тоже есть ключи, задачи и своя песочница. Войти под ней нельзя.
def spaces():
    return [user(r['n']) for r in db.execute('SELECT n FROM users ORDER BY n').fetchall()]


def users():
    return [u for u in spaces() if not u.get('team')]


def teams(n):
    return [t for t in spaces() if t.get('team') and n in t['members']]


def add_team(name, owner):
    return add_user('team:' + secrets.token_hex(8), team=True, name=name, admin=False, hash='', owner=owner, members=[owner], invite=secrets.token_hex(8))


def team_by_invite(code):
    return next((t for t in spaces() if t.get('team') and hmac.compare_digest(t['invite'].encode(), code.encode())), None)


def by_mail(mail):
    r = db.execute('SELECT n FROM users WHERE mail=?', (mail.strip().lower(),)).fetchone()
    u = user(r['n']) if r else None
    return u if u and not u.get('team') else None


def add_user(mail, **data):
    return user(db.execute('INSERT INTO users(mail,data) VALUES(?,?)', (mail.strip().lower(), json.dumps({'keys': [], 'github': None, 'blocked': False, **data}))).lastrowid)


def set_user(n, **new):
    u = user(n)
    if u:
        u.update(new)
        db.execute('UPDATE users SET data=? WHERE n=?', (json.dumps({k: v for k, v in u.items() if k not in ('n', 'mail')}), n))
    return u


def drop_user(n):
    for table in ('tasks', 'sessions', 'users'):
        db.execute(f'DELETE FROM {table} WHERE n=?', (n,))


# Приглашения: у каждого человека три кода, каждый пускает одного новичка.
CODES = 3
LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'  # без похожих друг на друга знаков


def codes(u):
    """Коды человека. Появляются при первом обращении и больше не меняются."""
    if not u.get('codes'):
        u = set_user(u['n'], codes=[{'code': ''.join(secrets.choice(LETTERS) for _ in range(10)), 'used': None} for _ in range(CODES)])
    return u['codes']


def inviter(code):
    """Чей это неиспользованный код. У того, кому закрыли доступ, коды не работают."""
    code = code.strip().upper().encode()
    return next((u for u in users() if not u['blocked'] for c in u.get('codes', []) if not c['used'] and hmac.compare_digest(c['code'].encode(), code)), None)


def spend(n, code, name):
    set_user(n, codes=[{**c, 'used': name} if c['code'] == code.strip().upper() else c for c in user(n)['codes']])


_nobody = hashed('')


def password_ok(u, password):
    # Для незнакомой почты тоже считаем хеш, чтобы время ответа ничего не выдавало.
    good = u['hash'] if u else _nobody
    return hmac.compare_digest(hashed(password, good.split(':')[0]), good) and bool(u)


digest = lambda token: hashlib.sha256(token.encode()).hexdigest()


def session_new(n):
    token = secrets.token_urlsafe(32)
    db.execute('DELETE FROM sessions WHERE seen<?', (time.time() - 4 * WEEK,))
    db.execute('INSERT INTO sessions VALUES(?,?,?)', (digest(token), n, int(time.time())))
    return token


def session_user(token):
    if not token:
        return None
    id, now = digest(token), time.time()
    r = db.execute('SELECT n, seen FROM sessions WHERE id=?', (id,)).fetchone()
    if not r or r['seen'] < now - 4 * WEEK:
        return None
    if r['seen'] < now - 3600:
        db.execute('UPDATE sessions SET seen=? WHERE id=?', (int(now), id))
    u = user(r['n'])
    return u if u and not u['blocked'] else None


def session_drop(token):
    db.execute('DELETE FROM sessions WHERE id=?', (digest(token),))


def sessions_drop(n):
    db.execute('DELETE FROM sessions WHERE n=?', (n,))


_tries = {}


def throttle(ip, limit=8, window=900):
    """Не больше восьми неудачных попыток за 15 минут с одного адреса."""
    now = time.time()
    if len(_tries) > 5000:
        _tries.clear()
    _tries[ip] = [t for t in _tries.get(ip, []) if t > now - window]
    return len(_tries[ip]) < limit


def failed(ip):
    _tries.setdefault(ip, []).append(time.time())
