"""Вход через gh и постоянные репозитории. Песочница подменена."""
import os, sys, tempfile, time
os.environ['CABAN_DATA'] = tempfile.mkdtemp(); os.environ['CABAN_HTTPS'] = '0'; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import httpx
from fastapi.testclient import TestClient
from caban import store, boxes, engine, app as A
cmds, state = [], {'token': '', 'fail': False}
class Box:
    busy, n = 0, 1
async def wake(n): return Box
async def sh(n, cmd, cwd=None, timeout=120):
    cmds.append(cmd)
    if 'auth login -h' in cmd and 'setsid' in cmd: return 0, '! First copy your one-time code: AB12-CD34\nOpen this URL...', ''
    if cmd.startswith('gh auth token'): return (0, state['token'], '') if state['token'] else (1, '', '')
    if 'repo clone' in cmd: return (1, '', 'no') if state['fail'] else (0, '', '')
    return 0, '', ''
async def gh(method, path, token, **kw): return httpx.Response(200, json={'login': 'octo'})
real = A.asyncio.sleep
async def fast(s): await real(0.01)
boxes.wake = wake; engine.sh = sh; A.github = gh; A.asyncio.sleep = fast
def ok(n, c, x=''): print('ok  ' if c else 'FAIL', n, '' if c else x)
a = TestClient(A.app, headers={'X-Caban': '1'})
a.post('/api/join', json={'name': 'a', 'mail': 'a@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1'})
ok('репо без входа нельзя', a.post('/api/repos/mine', json={'repo': 'o/r'}).status_code == 400)
ok('токен руками не принимаем', a.put('/api/github', json={'value': 'ghp_x'}).status_code == 400)
# фоновому ожиданию нужен живущий цикл событий
boot, A.app.router.on_startup = A.app.router.on_startup[:], []
with TestClient(A.app, headers={'X-Caban': '1'}) as a:
    a.post('/api/login', json={'mail': 'a@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1'})
    r = a.post('/api/github/login', json={}); ok('выдали код', r.json().get('code') == 'AB12-CD34', r.text)
    ok('ждём', a.get('/api/github/login').json()['state'] == 'waiting')
    state['token'] = 'gho_test'; time.sleep(0.5)
    r = a.get('/api/github/login').json(); ok('вошли', r['state'] == 'done' and r['me']['github'] == 'octo' and Box.busy == 0, (r, Box.busy))
    ok('токен сайту не отдаём', 'gho_test' not in str(r) + a.get('/api/me').text)
    r = a.post('/api/repos/mine', json={'repo': 'https://github.com/o/r.git'}); ok('репозиторий добавлен', r.json()['repos'] == ['o/r'], r.text)
    for bad in ('o/..', '../x', 'o/r/s', 'o r', 'o/r;rm'):
        ok('кривое имя ' + bad, a.post('/api/repos/mine', json={'repo': bad}).status_code == 400)
    state['fail'] = True; ok('не скачался, не записали', a.post('/api/repos/mine', json={'repo': 'o/x'}).status_code == 502 and a.get('/api/me').json()['repos'] == ['o/r'])
    ok('агенту сказано про gh и репо', 'gh и git' in engine.about({'n': 1, 'repo': ''}) and '/repos/o/r' in engine.about({'n': 1, 'repo': ''}))
    r = a.delete('/api/repos/mine/o/r'); ok('репозиторий удалён', r.json()['repos'] == [] and 'rm -rf' in cmds[-1], r.text)
    r = a.put('/api/github', json={'value': ''}); ok('выход', r.json()['github'] is None and any('gh auth logout' in c for c in cmds), r.text)
sys.stdout.flush(); os._exit(0)
