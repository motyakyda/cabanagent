"""Регистрация по кодам. Работает на любой машине: песочницы не нужны, база временная."""
import os, sys, tempfile
os.environ['CABAN_DATA'] = tempfile.mkdtemp(); os.environ['CABAN_HTTPS'] = '0'; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from fastapi.testclient import TestClient
from caban import store
from caban.app import app
ip = 0
def man():
    global ip
    ip += 1
    return TestClient(app, headers={'X-Caban': '1', 'X-Real-IP': f'10.0.0.{ip}'})
def ok(n, c, x=''): print('ok  ' if c else 'FAIL', n, '' if c else x)
def join(c, name, code=None): return c.post('/api/join', json={'name': name, 'mail': f'{name}@example.com', 'agree': '2026-12-30', 'password': 'test-pass-1', **({'code': code} if code is not None else {})})
a, b, c, d, e = (man() for _ in range(5))
ok('пусто', a.get('/api/hello').json() == {'first': True}); r = join(a, 'a'); ok('первый без кода и хозяин', r.status_code == 200 and r.json()['admin'], r.text)
ok('дальше не первый', a.get('/api/hello').json() == {'first': False})
ok('второй без кода не войдёт', join(b, 'b').status_code == 403 and join(b, 'b', '').status_code == 403 and join(b, 'b', 'ABC').status_code == 403)
k = a.get('/api/codes').json(); ok('у хозяина три разных кода', len({x['code'] for x in k}) == 3 and not any(x['used'] for x in k), k)
ok('коды не меняются', a.get('/api/codes').json() == k); ok('без входа кодов не видно', man().get('/api/codes').status_code == 401)
ok('занятая почта код не тратит', join(b, 'a', k[0]['code']).status_code == 409 and not a.get('/api/codes').json()[0]['used'])
r = join(b, 'b', ' ' + k[0]['code'].lower()); ok('второй по коду, не хозяин', r.status_code == 200 and not r.json()['admin'], r.text)
ok('код одноразовый', join(c, 'c', k[0]['code']).status_code == 403); ok('видно, кто пришёл', [x['used'] for x in a.get('/api/codes').json()] == ['b', None, None])
kb = b.get('/api/codes').json(); ok('у второго свои три', len(kb) == 3 and not {x['code'] for x in kb} & {x['code'] for x in k})
ok('третий по коду второго', join(c, 'c', kb[0]['code']).status_code == 200)
n = store.by_mail('b@example.com')['n']; a.post(f'/api/people/{n}/block', json={}); ok('коды закрытого не работают', join(d, 'd', kb[1]['code']).status_code == 403)
t = a.post('/api/teams', json={'name': 'Т'}).json(); inv = a.get('/api/team', headers={'X-Space': str(t['space'])}).json()['invite']
ok('командная ссылка не заменяет код', join(d, 'd', inv).status_code == 403); ok('а с аккаунтом работает', c.post('/api/teams/join', json={'code': inv}).json()['team'] == 'Т')
ok('остальные коды хозяина целы', join(d, 'd', k[1]['code']).status_code == 200 and join(e, 'e', k[2]['code']).status_code == 200)
f = man(); ok('перебор останавливается', [join(f, 'f', 'NOPE').status_code for _ in range(9)][-1] == 429)
sys.stdout.flush(); os._exit(0)
