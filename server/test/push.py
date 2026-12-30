"""Отправка ветки через шлюз: настоящий git push на локальный git-сервер вместо GitHub."""
import os, subprocess, sys, tempfile, threading, time, asyncio
os.environ['CABAN_DATA'] = tempfile.mkdtemp()
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, '/opt/caban-agent')
import httpx, uvicorn
from caban import gate, store
R = tempfile.mkdtemp(); seen = []
sh = lambda c, d=R: subprocess.run(c, shell=True, cwd=d, capture_output=True, text=True)
sh('mkdir -p o; git init -q --bare o/r.git; git -C o/r.git config http.receivepack true; git init -q -b main s; cd s; git config user.email a@b; git config user.name a; echo 1 > a; git add .; git commit -qm 1; git push -q ../o/r.git main')
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do(self):
        p, _, q = self.path.partition('?'); n = int(self.headers.get('Content-Length') or 0); seen.append(self.headers.get('Authorization'))
        e = {**os.environ, 'GIT_PROJECT_ROOT': R, 'GIT_HTTP_EXPORT_ALL': '1', 'PATH_INFO': p, 'QUERY_STRING': q, 'REQUEST_METHOD': self.command, 'CONTENT_TYPE': self.headers.get('Content-Type', ''), 'CONTENT_LENGTH': str(n)}
        o = subprocess.run(['git', 'http-backend'], input=self.rfile.read(n), env=e, capture_output=True).stdout; h, _, b = o.partition(b'\r\n\r\n')
        self.send_response(200); [self.send_header(*x.decode().split(': ', 1)) for x in h.split(b'\r\n')]; self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    do_GET = do_POST = do
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 9921), H).serve_forever, daemon=True).start()
relay = gate.relay
gate.relay = lambda m, u, *a, **k: relay(m, u.replace('https://github.com', 'http://127.0.0.1:9921'), *a, **k)
threading.Thread(target=lambda: uvicorn.run(gate.app, port=9922, log_level='error'), daemon=True).start(); time.sleep(1.5)
n = store.add_user('a@x.y', name='a', hash='', admin=False)['n']; store.set_user(n, github={'token': 'T', 'login': 'x'})
store.save({'id': 'aaaaaaaaaa', 'n': n, 'job': None, 'created': 1, 'repo': 'o/r', 'branch': 'caban/aaaaaaaaaa'})
U = f"http://127.0.0.1:9922/git/{gate.token_for('aaaaaaaaaa')}"
def ok(n, c, x=''): print('ok  ' if c else 'FAIL', n, '' if c else x)
r = sh(f'git clone -q {U}/o/r.git w && cd w && git config user.email a@b && git config user.name a && head -c 3000000 /dev/urandom > big && git add . && git commit -qm 2'); ok('клон', r.returncode == 0, r.stderr)
w = R + '/w'; push = lambda ref, u=U, repo='o/r': sh(f'git -c http.postBuffer=67108864 push -q --force {u}/{repo}.git HEAD:refs/heads/{ref}', w)
ok('без кнопки отправка закрыта', push('caban/aaaaaaaaaa').returncode != 0)
gate.PUSH['aaaaaaaaaa'] = time.time() + 60
ok('в main нельзя', push('main').returncode != 0); ok('в чужую ветку нельзя', push('caban/other').returncode != 0)
ok('удалить main нельзя', sh(f'git push -q {U}/o/r.git :refs/heads/main', w).returncode != 0)
r = push('caban/aaaaaaaaaa'); ok('своя ветка уходит', r.returncode == 0, r.stderr)
ok('другой репозиторий закрыт', push('caban/aaaaaaaaaa', repo='o/x').returncode != 0); ok('чужой токен закрыт', push('caban/aaaaaaaaaa', u=U + 'x').returncode != 0)
ok('ветки на месте', sh('git -C o/r.git for-each-ref --format="%(refname)"').stdout.split() == ['refs/heads/caban/aaaaaaaaaa', 'refs/heads/main'])
ok('токен добавляет шлюз', all(x and x.startswith('Basic ') for x in seen))
os._exit(0)
