"""Хранилище и перенос в Drive. Песочница и Google подменены; загрузчик проверяется на настоящем HTTP."""
import base64, hashlib, json, os, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, HTTPServer
os.environ['CABAN_DATA'] = tempfile.mkdtemp(); os.environ['CABAN_HTTPS'] = '0'; ROOT = os.path.join(os.path.dirname(__file__), '..'); sys.path.insert(0, ROOT)
import httpx
from fastapi.testclient import TestClient
from caban import store, boxes, engine, app as A, storage as S
def ok(n, c, x=''): print('ok  ' if c else 'FAIL', n, '' if c else x)

got = bytearray()
class Drive(BaseHTTPRequestHandler):
    def do_PUT(self):
        got.extend(self.rfile.read(int(self.headers['Content-Length'])))
        last = not self.headers['Content-Range'].endswith('/*')
        self.send_response(200 if last else 308); body = b'{"id":"F1"}' if last else b''
        self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
srv = HTTPServer(('127.0.0.1', 0), Drive); threading.Thread(target=srv.serve_forever, daemon=True).start()
for size in (10, 3000, 4096):
    got.clear(); data = os.urandom(size)
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'caban', 'upload.py'), f'http://127.0.0.1:{srv.server_port}/u', '1024'], input=data, capture_output=True, timeout=30)
    out = json.loads(r.stdout or b'{}')
    ok(f'загрузчик, {size} байт', bytes(got) == data and out.get('md5') == hashlib.md5(data).hexdigest() and out.get('size') == size, r.stderr)

cmds, state = [], {'rc': '0 0', 'md5': 'abc'}
class Box: busy, n = 0, 1
async def wake(n): return Box
async def states(b, ids): return {i: 'finished' for i in ids}
async def sh(n, cmd, cwd=None, timeout=120):
    cmds.append(cmd)
    if 'du -s' in cmd: return 0, f'5000\t/work/aaaaaaaaaa\n7000\t/work/repos/o/r\n300\t/tmp\n100\t/work/.engine\n@ 12400 1500000\n', ''
    if cmd.startswith('cat /dev/shm/up.rc'): return 0, state['rc'], ''
    if cmd == 'cat /dev/shm/up.out': return 0, json.dumps({'id': 'F1', 'md5': 'abc', 'size': 9}), ''
    if 'rev-parse' in cmd: return 0, 'newbase\n', ''
    return 0, '', ''
async def google(method, url, **kw):
    if url.endswith('/device/code'): return httpx.Response(200, json={'device_code': 'd', 'user_code': 'WXYZ', 'verification_url': 'https://www.google.com/device', 'interval': 0, 'expires_in': 30})
    if url.endswith('/token'): return httpx.Response(200, json={'access_token': 'acc', 'refresh_token': 'ref'})
    if method == 'POST': return httpx.Response(200, headers={'location': 'https://up.example/s?id=1'})
    return httpx.Response(200, json={'md5Checksum': state['md5'], 'size': '9'})
real = S.asyncio.sleep
async def fast(s): await real(0.01)
boxes.wake = wake; engine.sh = sh; engine.states = states; S.google = google; S.asyncio.sleep = fast
A.app.router.on_startup = []
def make():
    store.save({'id': 'aaaaaaaaaa', 'n': 1, 'created': 1, 'title': "Отчёт; rm -rf / '", 'prompt': 'p', 'model': 'm', 'repo': '', 'branch': '', 'phase': 'code', 'ask': 'risky', 'wishes': '',
                'state': 'ready', 'job': None, 'convs': ['c'], 'base': 'old', 'pr': None, 'error': None, 'by': None, 'authors': ['a']})
def wait(a):
    for _ in range(100):
        j = a.get('/api/storage').json()['job']
        if j['state'] != 'running': return j
        time.sleep(0.05)
with TestClient(A.app, headers={'X-Caban': '1'}) as a:
    a.post('/api/join', json={'name': 'a', 'mail': 'a@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1'}); make(); store.set_user(1, repos=['o/r'])
    b = TestClient(A.app, headers={'X-Caban': '1'})
    b.post('/api/join', json={'name': 'b', 'mail': 'b@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1', 'code': a.get('/api/codes').json()[0]['code']})
    r = a.get('/api/storage').json(); ok('список и размеры', [(i['key'], i['size']) for i in r['items']] == [('cache', 300), ('repo:o/r', 7000), ('chat:aaaaaaaaaa', 5000)] and r['used'] == 12400, r)
    ok('чужое не стереть', b.post('/api/storage/clean', json={'keys': ['chat:aaaaaaaaaa']}).status_code == 404)
    ok('выдуманное не стереть', a.post('/api/storage/clean', json={'keys': ['repo:../..']}).status_code == 404)
    ok('без Drive не перенести', a.post('/api/storage/clean', json={'keys': ['repo:o/r'], 'drive': True}).status_code == 400)
    ok('ключи Google только хозяину', b.put('/api/drive/app', json={'id': 'x.apps.googleusercontent.com', 'secret': 's'}).status_code == 403)
    ok('ключи сохранены', a.put('/api/drive/app', json={'id': 'x.apps.googleusercontent.com', 'secret': 'top-secret'}).status_code == 200)
    ok('код Google', b.post('/api/drive/login', json={}).json()['code'] == 'WXYZ'); a.post('/api/drive/login', json={}); time.sleep(0.3)
    ok('подключился', a.get('/api/drive/login').json()['state'] == 'done' and a.get('/api/storage').json()['drive']['connected'])
    ok('секреты не утекают', not any(x in a.get('/api/me').text + a.get('/api/storage').text for x in ('top-secret', 'ref"', 'acc"')))
    for name, key, value in (('обрыв загрузки', 'rc', '0 1'), ('не совпала сумма', 'md5', 'zzz')):
        state[key] = value; cmds.clear(); a.post('/api/storage/clean', json={'keys': ['chat:aaaaaaaaaa', 'repo:o/r'], 'drive': True}); j = wait(a)
        ok(name + ': ничего не удалено', j['state'] == 'failed' and not any('rm -rf /work' in c for c in cmds) and store.user(1)['repos'] == ['o/r'] and Box.busy == 0, (j, Box.busy))
        state.update(rc='0 0', md5='abc')
    cmds.clear(); a.post('/api/storage/clean', json={'keys': ['chat:aaaaaaaaaa', 'repo:o/r'], 'drive': True}); j = wait(a)
    ok('перенесено и очищено', j['state'] == 'done' and store.user(1)['repos'] == [] and store.task('aaaaaaaaaa')['base'] == 'newbase', j)
    script = next(base64.b64decode(c.split('&& echo ')[1].split(' |')[0]).decode() for c in cmds if 'up.sh' in c and 'base64' in c)
    ok('название чата не стало командой', "rm -rf / " not in script and '; rm' not in script, script)
    r = a.post('/api/browser', json={'name': 'Работа'}).json(); new = r['active']; ok('профиль создан', len(r['profiles']) == 2 and new != 'main', r)
    ok('чужой профиль не выбрать', b.put(f'/api/browser/{new}').status_code == 404 and a.put('/api/browser/..').status_code in (404, 405))
    ok('выбор профиля', a.put('/api/browser/main').json()['active'] == 'main')
    cmds.clear(); ok('очистить входы', len(a.delete('/api/browser/main?keep=true').json()['profiles']) == 2 and any('caban-browser/main"' in c for c in cmds))
    r = a.delete(f'/api/browser/{new}').json(); ok('профиль удалён', len(r['profiles']) == 1, r); ok('последний не удалить', a.delete('/api/browser/main').status_code == 400)
    cmds.clear(); ok('кэш чистится', a.post('/api/storage/clean', json={'keys': ['cache']}).status_code == 200 and any('.cache' in c and 'rm -rf' in c for c in cmds))
    store.patch('aaaaaaaaaa', job={'x': 1}); ok('во время задачи нельзя', a.post('/api/storage/clean', json={'keys': ['cache']}).status_code == 409)
sys.stdout.flush(); os._exit(0)
