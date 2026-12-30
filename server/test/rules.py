"""Согласие с правилами: регистрация, запись, новая версия и режим Aliberated."""
exec(open(__file__.replace('rules.py', 'chats.py'), encoding='utf-8').read().split("def make(i):")[0])
import caban.app as site
F = site.FREE; site.gateway = None
J = {'name': 'c', 'mail': 'c@x.ru', 'password': 'test-pass-1', 'code': a.get('/api/codes').json()[1]['code']}
c = TestClient(app, headers=H)
ok('без галочки не зарегистрироваться', c.post('/api/join', json=J).status_code == 400 and c.post('/api/join', json={**J, 'agree': 'old'}).status_code == 400 and not store.by_mail('c@x.ru'))
r = store.user(1)['agreed']; ok('согласие записано', len(r) == 1 and r[0]['what'] == 'rules' and r[0]['version'] == site.RULES and r[0]['at'] > 1e9, r)
store.set_user(1, keys=[{'id': 'k', 'value': 'v', 'models': ['m', F]}])
new = lambda m: a.post('/api/tasks', json={'text': 'x', 'model': m})
ok('обычная модель работает', new('m').status_code == 200)
ok('Aliberated без согласия закрыт', new(F).status_code == 403 and a.patch('/api/tasks/' + store.tasks(1)[0]['id'], json={'model': F}).status_code == 403)
r = a.post('/api/agree', json={'what': 'aliberated', 'version': site.RULES}); ok('согласие с режимом', r.json()['agreed'] == {'rules': True, 'aliberated': True} and new(F).status_code == 200, r.text)
a.post('/api/agree', json={'what': 'aliberated', 'version': site.RULES}); ok('вторая запись не нужна', len(store.user(1)['agreed']) == 2)
site.RULES = 'next'
ok('новая версия: спрашиваем заново', a.get('/api/me').json()['agreed'] == {'rules': False, 'aliberated': False} and new('m').status_code == 403)
ok('старая страница не примет новую', a.post('/api/agree', json={'what': 'rules', 'version': '2026-12-30'}).status_code == 409)
a.post('/api/agree', json={'what': 'rules', 'version': 'next'}); ok('приняли, прошлая запись цела', new('m').status_code == 200 and len(store.user(1)['agreed']) == 3)
store.set_user(2, agreed=[]); ok('старый аккаунт входит, но не запускает', b.get('/api/me').json()['agreed']['rules'] is False and b.post('/api/tasks', json={'text': 'x', 'model': 'm'}).status_code == 403)
ok('без входа нельзя', TestClient(app, headers=H).post('/api/agree', json={'what': 'rules', 'version': 'next'}).status_code == 401)
sys.stdout.flush(); os._exit(0)
