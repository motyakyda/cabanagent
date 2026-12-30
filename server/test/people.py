"""Друзья: приглашение, раздельные данные, изоляция песочниц, доступ хозяина. Запускать после flow.py."""
import subprocess, sys, time, httpx
exec(open('/opt/caban-agent/test/flow.py').read().split("ok('без входа 401'")[0].split('"""', 2)[2])
A, B = c, httpx.Client(base_url='http://127.0.0.1:8770', headers={'X-Caban': '1'}, timeout=60)
ok('хозяин вошёл', A.post('/api/login', json={'mail': 'test@example.com', 'agree': '2026-12-30', 'password': 'test-pass-456'}).status_code == 200)
inv = A.get('/api/codes').json()[0]['code']
F = {'name': 'Друг', 'mail': 'friend@example.com', 'agree': '2026-12-30', 'password': 'friend-pass-1'}
ok('без приглашения нельзя', B.post('/api/join', json={**F, 'code': 'nope'}).status_code == 403)
r = B.post('/api/join', json={**F, 'code': inv}); ok('друг вошёл по приглашению', r.status_code == 200 and not r.json()['admin'] and r.json()['keys'] == [], r.text)
ok('код одноразовый', B.post('/api/join', json={**F, 'mail': 'z@example.com', 'code': inv}).status_code == 403)
own = A.get('/api/tasks').json()[0]['id']
ok('чужих задач не видно', B.get('/api/tasks').json() == [])
ok('чужая задача закрыта', all(x == 404 for x in [B.get(f'/api/tasks/{own}/changes').status_code, B.get(f'/api/tasks/{own}/stream').status_code, B.get(f'/api/tasks/{own}/zip').status_code, B.post(f'/api/tasks/{own}/say', json={'text': 'x'}).status_code, B.post(f'/api/tasks/{own}/pr', json={}).status_code, B.delete(f'/api/tasks/{own}').status_code]))
ok('список людей только хозяину', B.get('/api/people').status_code == 403 and B.post('/api/people/1/block', json={}).status_code == 403)
ok('ключа хозяина у друга нет', B.post('/api/tasks', json={'text': 'x', 'model': 'fake-coder'}).status_code == 400)
B.post('/api/keys', json={'value': 'sk-test-deep'}); r = B.post('/api/tasks', json={'text': 'Задача друга', 'model': 'deepseek-fake', 'ask': 'never'}); fid = r.json()['id']
A.get(f'/api/tasks/{own}/changes')  # будит песочницу хозяина
c = B; t = wait(fid, ('finished',), 60); ok('задача друга в своей песочнице', t['status'] == 'finished', t)
ps = subprocess.run('podman ps --format {{.Names}}', shell=True, capture_output=True, text=True).stdout.split(); ok('две песочницы', sorted(ps) == ['caban-u1', 'caban-u2'], ps)
def inside(n, cmd): return subprocess.run(['podman', 'exec', f'caban-u{n}', 'timeout', '4', 'bash', '-c', cmd], capture_output=True, text=True)
ok('файлы только свои', fid in inside(2, 'ls /work').stdout and own not in inside(2, 'ls /work').stdout)
net = {n: inside(n, "getent hosts gate | cut -d' ' -f1").stdout.strip() for n in (1, 2)}
o = {n: subprocess.run(['podman', 'inspect', f'caban-u{n}', '--format', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'], capture_output=True, text=True).stdout.strip() for n in (1, 2)}
closed = lambda n, host, port: inside(n, f'echo > /dev/tcp/{host}/{port}').returncode != 0
ok('сосед недоступен', closed(2, o[1], 8000) and closed(1, o[2], 8000), o)
ok('шлюз доступен', not closed(2, 'gate', 8772)); ok('шлюз соседа недоступен', net[1] != net[2] and closed(2, net[1], 8772), net)
ok('узел закрыт', all(closed(2, net[2], p) for p in (22, 3000, 5432, 8770, 8781, 8782))); ok('метаданные закрыты', closed(2, '169.254.169.254', 80)); ok('почта закрыта', closed(2, 'smtp.gmail.com', 25))
ok('интернет есть', inside(2, 'curl -sf -m 4 https://pypi.org -o /dev/null').returncode == 0); ok('диск свой', '1.5G' in inside(2, 'df -h /work | tail -1').stdout or '1.4G' in inside(2, 'df -h /work | tail -1').stdout, inside(2, 'df -h /work').stdout)
T = A.post('/api/teams', json={'name': 'Бригада'}).json(); tn = str(T['space']); ok('команда создана', T['team'] == 'Бригада' and T['boss'] and T['keys'] == [], T)
ok('ключи команды отдельные', A.get('/api/models', headers={'X-Space': tn}).json() == [])
ok('чужому в команду нельзя', B.get('/api/tasks', headers={'X-Space': tn}).status_code == 403 and B.get('/api/team', headers={'X-Space': tn}).status_code == 403)
A.post('/api/keys', json={'value': 'sk-test-deep'}, headers={'X-Space': tn})
code = A.get('/api/team', headers={'X-Space': tn}).json()['invite']
ok('кривая ссылка', B.post('/api/teams/join', json={'code': 'zz'}).status_code == 403)
r = B.post('/api/teams/join', json={'code': code}); ok('друг в команде', r.json()['team'] == 'Бригада' and not r.json()['boss'], r.text)
H = {'X-Space': tn}; ok('участник не меняет ключи и состав', B.post('/api/keys', json={'value': 'x'}, headers=H).status_code == 403 and B.post('/api/team/invite', json={}, headers=H).status_code == 403 and B.get('/api/team', headers=H).json()['invite'] is None)
ok('ключ команды не виден целиком', 'sk-test' not in B.get('/api/me', headers=H).text)
r = B.post('/api/tasks', json={'text': 'Общая задача', 'model': 'deepseek-fake', 'plan': True}, headers=H); cid = r.json()['id']
end = time.time() + 80
while time.time() < end and (t := next(x for x in A.get('/api/tasks', headers=H).json() if x['id'] == cid))['status'] != 'finished': time.sleep(1)
ok('хозяин видит задачу друга в команде', t['status'] == 'finished' and t['by'] == 'Друг', t)
ok('личные списки не смешались', cid not in [x['id'] for x in A.get('/api/tasks').json() + B.get('/api/tasks').json()])
c = A; f = feed(cid); ok('в ленте видно автора', [i.get('by') for i in f.values() if i['t'] == 'user'] == ['Друг'], f)
ok('у команды своя песочница', f"caban-u{tn}" in subprocess.run('podman ps --format {{.Names}}', shell=True, capture_output=True, text=True).stdout)
A.post('/api/team/kick?member=2', json={}, headers=H); ok('исключённый не видит команду и не вернётся по ссылке', B.get(f'/api/tasks/{cid}/changes').status_code == 404 and B.get('/api/tasks', headers=H).status_code == 403 and B.post('/api/teams/join', json={'code': code}).status_code == 403)
r = A.post('/api/team/delete', json={}, headers=H); ok('команда удалена', r.json()['teams'] == [] and r.json()['space'] == 1, r.text)
ok('модель зовут только по делу', 'IndexError' not in subprocess.run(['journalctl', '-u', 'caban-fake', '--since', '-5min', '-o', 'cat', '--no-pager'], capture_output=True, text=True).stdout)
ok('блокировка', A.post('/api/people/2/block', json={}).status_code == 200 and B.get('/api/me').status_code == 401 and B.post('/api/login', json=F).status_code == 403)
A.post('/api/people/2/unblock', json={}); ok('разблокировка', B.post('/api/login', json=F).status_code == 200)
ok('уйти с неверным паролем нельзя', B.post('/api/leave', json={'password': 'x'}).status_code == 403)
ok('друг удалил себя', B.post('/api/leave', json={'password': F['password']}).status_code == 200 and len(A.get('/api/people').json()['people']) == 1)
ok('диск друга удалён', subprocess.run('ls /var/lib/caban-boxes', shell=True, capture_output=True, text=True).stdout.split() == ['u1.img'])
