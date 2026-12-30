"""Настройки, удаление чатов и скачивание файлов. Песочницы подменены: проверяется только сайт."""
import os, sys, tempfile
os.environ['CABAN_DATA'] = tempfile.mkdtemp(); os.environ['CABAN_HTTPS'] = '0'; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import httpx
from fastapi.testclient import TestClient
from caban import store, boxes, engine
from caban.app import app
sent, live, asked = [], {'on': False}, []
async def fake(n, method, path, *a, **k):
    sent.append((method, path)); return [] if method == 'GET' else {'exit_code': 0}
def box(req):
    p = req.url.params['path']; asked.append(p)
    return httpx.Response(200, content=b'hello') if p.endswith('.txt') else httpx.Response(404)
class Box:
    busy, n = 0, 1
    http = httpx.AsyncClient(transport=httpx.MockTransport(box), base_url='http://box')
async def wake(n): return Box
engine.call = fake; boxes.awake = lambda n: Box if live['on'] else None; boxes.wake = wake
def ok(n, c, x=''): print('ok  ' if c else 'FAIL', n, '' if c else x)
H = {'X-Caban': '1'}
a, b = TestClient(app, headers=H), TestClient(app, headers=H)
a.post('/api/join', json={'name': 'a', 'mail': 'a@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1'})
b.post('/api/join', json={'name': 'b', 'mail': 'b@x.ru', 'agree': '2026-12-30', 'password': 'test-pass-1', 'code': a.get('/api/codes').json()[0]['code']})
def make(i):
    store.save({'id': i, 'n': 1, 'created': 1, 'title': 'старое', 'prompt': 'p', 'model': 'm', 'repo': '', 'branch': '', 'phase': 'code', 'ask': 'risky', 'wishes': '',
                'state': 'ready', 'job': None, 'convs': ['c' + i], 'base': None, 'pr': None, 'error': None, 'by': None, 'authors': ['a']})
make('aaaaaaaaaa'); make('bbbbbbbbbb'); u = '/api/tasks/aaaaaaaaaa'; f = u + '/file'
r = a.get(f, params={'path': 'out/Отчёт 1.txt'}); ok('файл скачивается', r.status_code == 200 and r.content == b'hello' and r.headers['content-disposition'].startswith('attachment;') and '%20' in r.headers['content-disposition'] and Box.busy == 0, (r.status_code, r.text, Box.busy))
ok('полный путь тоже', a.get(f, params={'path': '/work/aaaaaaaaaa/x.txt'}).status_code == 200 and asked[-1].endswith('/aaaaaaaaaa/x.txt'), asked[-1])
a.get(f, params={'path': '../../etc/x.txt'}); ok('из папки не выйти', asked[-1].endswith('/aaaaaaaaaa/etc/x.txt'), asked[-1])
ok('.git закрыт', a.get(f, params={'path': '.git/config'}).status_code == 404 and a.get(f, params={'path': 'a/../.git/x.txt'}).status_code == 404)
ok('нет файла', a.get(f, params={'path': 'no.bin'}).status_code == 404 and Box.busy == 0)
ok('чужой файл закрыт', b.get(f, params={'path': 'x.txt'}).status_code == 404 and TestClient(app).get(f, params={'path': 'x.txt'}).status_code == 401)
ok('переименование', a.patch(u, json={'title': '  Новое  '}).status_code == 200 and store.task('aaaaaaaaaa')['title'] == 'Новое')
ok('пустое название нельзя', a.patch(u, json={'title': '  '}).status_code == 400)
ok('чужой чат закрыт', b.patch(u, json={'title': 'x'}).status_code == 404 and b.delete(u).status_code == 404)
ok('без заголовка нельзя', a.patch(u, json={'title': 'x'}, headers={'X-Caban': ''}).status_code == 403)
ok('кривая настройка', a.patch(u, json={'ask': 'x'}).status_code == 422)
r = a.patch(u, json={'ask': 'all'}); t = store.task('aaaaaaaaaa'); ok('спит: запомнили и не будим', r.status_code == 200 and t['ask'] == 'all' and t['reask'] and not sent, sent)
live['on'] = True; a.patch(u, json={'ask': 'never'}); ok('не спит: применили сразу', sent[-1][1].endswith('/confirmation_policy') and not store.task('aaaaaaaaaa')['reask'], sent)
ok('настройка в списке', {x['id']: x['ask'] for x in a.get('/api/tasks').json()}['aaaaaaaaaa'] == 'never')
from caban import gate
got = []
async def relay(m, url, h, body, params=None):
    import json; got.append((h['Authorization'], json.loads(body))); return gate.Response('{}')
gate.relay = relay
store.set_user(1, keys=[{'id': 'k1', 'value': 'one', 'models': ['m']}, {'id': 'k2', 'value': 'two', 'models': ['m2']}])
ok('смена модели', a.patch(u, json={'model': 'm2'}).status_code == 200 and store.task('aaaaaaaaaa')['model'] == 'm2')
ok('чужая модель нельзя', a.patch(u, json={'model': 'zzz'}).status_code == 400 and b.patch(u, json={'model': 'm'}).status_code == 404 and store.task('aaaaaaaaaa')['model'] == 'm2')
r = TestClient(gate.app).post('/llm/v1/chat/completions', headers={'Authorization': 'Bearer ' + gate.token_for('aaaaaaaaaa')}, json={'model': 'm', 'messages': [{'role': 'user', 'content': 'привет'}]})
ok('шлюз шлёт в новую модель с её ключом', r.status_code == 200 and got[-1][0] == 'Bearer two' and got[-1][1] == {'model': 'm2', 'messages': [{'role': 'user', 'content': 'привет'}]}, (r.text, got))
ok('удаление', a.delete(u).status_code == 200 and not store.task('aaaaaaaaaa'))
async def broken(*a, **k): raise engine.Trouble('нет мест')
engine.call = broken
ok('удаляется и без песочницы', a.delete('/api/tasks/bbbbbbbbbb').status_code == 200 and not store.tasks(1))
sys.stdout.flush(); os._exit(0)
