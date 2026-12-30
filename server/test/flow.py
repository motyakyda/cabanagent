"""Проход по API от регистрации до удаления. Запуск на узле: python flow.py КОД"""
import json, sys, threading, time, httpx
c = httpx.Client(base_url='http://127.0.0.1:8770', headers={'X-Caban': '1'}, timeout=60)
def ok(name, cond, extra=''): print('ok  ' if cond else 'FAIL', name, extra if not cond else '')
def wait(id, want, s=70):
    end = time.time() + s
    while time.time() < end:
        t = next(x for x in c.get('/api/tasks').json() if x['id'] == id)
        if t['status'] in want: return t
        if t['status'] in ('failed', 'error'): break
        time.sleep(.7)
    print('    статус', t); return t
def feed(id, s=2):
    out = {}; end = time.time() + s
    with c.stream('GET', f'/api/tasks/{id}/stream', timeout=20) as r:
        for line in r.iter_lines():
            if line.startswith('data: '):
                for i in json.loads(line[6:]):
                    k = i.get('id') or i['t']; out[k] = {**out.get(k, {}), **i}
            if time.time() > end or (line.startswith('data') and 'status' in out and s < 3): break
    return out
ok('без входа 401', c.get('/api/tasks').status_code == 401)
ok('чужой сайт 403', httpx.post('http://127.0.0.1:8770/api/login', json={'mail': 'a', 'agree': '2026-12-30', 'password': 'b'}).status_code == 403)
J = {'name': 'Тест', 'mail': 'test@example.com', 'agree': '2026-12-30', 'password': 'test-pass-123'}
r = c.post('/api/join', json=J); ok('первый без кода', r.status_code == 200, r.text)
ok('второму нужен код', c.post('/api/join', json=J).status_code == 403)
ok('без ключа нельзя', c.post('/api/tasks', json={'text': 'x', 'model': 'm'}).status_code == 400)
ok('плохой ключ', c.post('/api/keys', json={'value': 'sk-nope'}).status_code == 400)
r = c.post('/api/keys', json={'value': 'sk-test-fake'}); ok('ключ и модели', r.json().get('models') == ['fake-broke', 'fake-coder'], r.text); ok('ключ не возвращается', 'sk-test' not in r.text)
r = c.post('/api/keys', json={'value': 'sk-test-deep'}); ok('второй ключ добавил модели', r.json().get('models') == ['deepseek-fake', 'fake-broke', 'fake-coder'], r.text)
ok('повтор ключа', c.post('/api/keys', json={'value': 'sk-test-deep'}).status_code == 400)
ok('чужая модель', c.post('/api/tasks', json={'text': 'x', 'model': 'nope'}).status_code == 400)
r = c.post('/api/tasks', json={'text': 'Сделай страницу', 'model': 'deepseek-fake'}); ok('задача', r.status_code == 200, r.text); id = r.json()['id']
t = wait(id, ('waiting_for_confirmation',)); ok('спросил про опасное', t['status'] == 'waiting_for_confirmation')
f = feed(id); ask = [i for i in f.values() if i.get('live')]
ok('в ленте команда на одобрении', [i.get('cmd') for i in ask] == ['rm -rf build'], ask)
ok('упавшая команда видна', any(i.get('bad') and i['t'] == 'run' for i in f.values()), f)
ok('правка посчитана', any(i['t'] == 'edit' and i.get('plus') == 1 and i.get('minus') == 1 for i in f.values()), [i for i in f.values() if i['t'] == 'edit'])
ok('список дел', 'todo' in f)
ok('ответ принят', c.post(f'/api/tasks/{id}/answer', json={'ok': True}).status_code == 200)
t = wait(id, ('finished',)); ok('закончил', t['status'] == 'finished')
r = c.get(f'/api/tasks/{id}/changes').json(); ok('правки', sorted(x['path'] for x in r['files']) == ['index.html', 'style.css'], r)
p = c.get(r['page']); ok('страница в песочнице браузера', p.status_code == 200 and 'sandbox' in p.headers['content-security-policy'], p.text[:200])
ok('стили рядом', c.get(r['page'].replace('index.html', 'style.css')).headers['content-type'].startswith('text/css'))
b = r['page'].rsplit('/', 1)[0]
ok('.git и выход из папки закрыты', c.get(b + '/.git/config').status_code == 404 and c.get(b + '/%2e%2e/.engine/conversations').status_code == 404)
z = c.get(f'/api/tasks/{id}/zip'); ok('архив', z.content[:2] == b'PK', z.text[:200])
ok('PR без репозитория нельзя', c.post(f'/api/tasks/{id}/pr', json={}).status_code == 400)
c.post(f'/api/tasks/{id}/say', json={'text': 'Ещё уточнение'}); time.sleep(3); wait(id, ('finished',)); f = feed(id)
ok('уточнение дошло', any('Понял уточнение' in i.get('text', '') for i in f.values()), [i.get('text') for i in f.values()])
r = c.post('/api/tasks', json={'text': 'Публичный репозиторий', 'model': 'fake-coder', 'plan': True, 'repo': 'octocat/Hello-World'}); pid = r.json()['id']
r = c.post('/api/tasks', json={'text': 'Сломанная', 'model': 'fake-broke'}); eid = r.json()['id']
r = c.post('/api/tasks', json={'text': 'Третья', 'model': 'fake-coder', 'plan': True}); qid = r.json()['id']; time.sleep(1); t = next(x for x in c.get('/api/tasks').json() if x['id'] == qid); ok('третья встала в очередь', t['status'] == 'queued' and t['place'] == 1, t)
t = wait(pid, ('finished',)); f = feed(pid); ok('план готов', any('1. Сделать' in i.get('text', '') for i in f.values()), f)
ok('в плане файлы не тронуты', c.get(f'/api/tasks/{pid}/changes').json()['files'] == [])
wait(eid, ('error',), 45); f = feed(eid); ok('нехватка средств понятна', any('не хватает' in i.get('text', '') for i in f.values()), [i for i in f.values() if i.get('t') == 'error'] or f)
t = wait(qid, ('finished',)); ok('очередь дошла сама', t['status'] == 'finished', t); c.delete(f'/api/tasks/{qid}')
ok('план одобрен', c.post(f'/api/tasks/{pid}/run', json={}).status_code == 200)
time.sleep(3); r = c.post(f'/api/tasks/{pid}/stop', json={}); ok('остановка', r.status_code == 200, r.text); t = wait(pid, ('paused',), 15); ok('встал на паузу', t['status'] == 'paused')
ok('продолжение', c.post(f'/api/tasks/{pid}/resume', json={}).status_code == 200); t = wait(pid, ('waiting_for_confirmation', 'finished')); f = feed(pid)
ok('план и работа в одной ленте', any('1. Сделать' in i.get('text', '') for i in f.values()) and any(i.get('text') == 'План одобрен, выполняй' for i in f.values()))
ok('запрет', c.post(f'/api/tasks/{pid}/answer', json={'ok': False}).status_code == 200); t = wait(pid, ('finished',), 15); f = feed(pid); ok('после запрета работает дальше', t['status'] == 'finished' and any(i.get('meta') == 'запрещено' for i in f.values()), t)
ok('удаление', all(c.delete(f'/api/tasks/{i}').status_code == 200 for i in (id, eid)))
ok('остался один', [x['id'] for x in c.get('/api/tasks').json()] == [pid])
ks = c.get('/api/me').json()['keys']; ok('ключ удаляется вместе с моделями', c.delete('/api/keys/' + ks[1]['id']).json()['models'] == ['fake-broke', 'fake-coder'])
ok('смена пароля', c.post('/api/password', json={'old': 'test-pass-123', 'new': 'test-pass-456'}).status_code == 200 and c.get('/api/me').status_code == 200)
ok('выход', c.post('/api/logout', json={}).status_code == 200 and c.get('/api/me').status_code == 401)
ok('старый пароль не подходит', c.post('/api/login', json={'mail': J['mail'], 'password': J['password']}).status_code == 403)
ok('вход', c.post('/api/login', json={'mail': J['mail'], 'password': 'test-pass-456'}).status_code == 200)
