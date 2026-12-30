"""Поддельная модель для проверки: отвечает по сценарию, денег не тратит. Запуск: python fake_llm.py 9911"""
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

def call(name, **a): return {'name': name, 'args': a}
WORK = [
    call('task_tracker', command='plan', task_list=[{'title': 'Сделать страницу', 'status': 'in_progress'}, {'title': 'Проверить', 'status': 'todo'}]),
    ('Начну со страницы.', lambda d: call('file_editor', command='create', path=f'{d}/index.html', file_text='<!doctype html>\n<meta charset="utf-8">\n<link rel="stylesheet" href="style.css">\n<h1>Привет от Кабана</h1>\n<script>document.body.append("скрипт работает; куки: [" + (()=>{try{return document.cookie}catch(e){return "закрыты"}})() + "]")</script>\n')),
    lambda d: call('file_editor', command='create', path=f'{d}/style.css', file_text='body { background: #123; color: #fff }\n'),
    lambda d: call('file_editor', command='str_replace', path=f'{d}/style.css', old_str='#123', new_str='#246'),
    call('terminal', command='python3 -c "assert 1 == 2, 1"'),
    ('Тест упал, как и ожидалось. Чищу временное.', call('terminal', command='sleep 3; ls -la; echo готово')),
    call('terminal', command='rm -rf build', security_risk='HIGH'),
    call('finish', message='Готово. Страница лежит в **index.html**, стили в `style.css`.\n\n- проверил запуск\n- в настоящем браузере не открывал'),
]
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, x):
        b = json.dumps(x, ensure_ascii=False).encode(); self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    KEYS = {'Bearer sk-test-fake': ('fake-coder', 'fake-broke', 'text-embedding-x'), 'Bearer sk-test-deep': ('deepseek-fake',)}
    def ok(self): return self.KEYS.get(self.headers.get('Authorization'))
    def do_GET(self): self.out(200, {'data': [{'id': i} for i in self.ok()]}) if self.ok() else self.out(401, {'error': {'message': 'invalid token'}})
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if b['model'] not in (self.ok() or ()): return self.out(401, {'error': {'message': 'invalid token'}})
        if b['model'] == 'fake-broke': return self.out(403, {'error': {'message': 'insufficient_user_quota', 'code': 'insufficient_user_quota'}})
        names = {t['function']['name']: t['function'] for t in b.get('tools') or []}
        last = max(i for i, m in enumerate(b['messages']) if m['role'] == 'user')
        n = sum(m['role'] == 'assistant' for m in b['messages'][last:])
        sys_text = json.dumps(b['messages'][0], ensure_ascii=False); d = '/work/' + sys_text.split('Рабочая папка: /work/')[1][:10]
        if 'terminal' not in names: s = call('glob', pattern='**/*') if n == 0 else '1. Сделать страницу\n2. Прогнать проверку\n3. Рассказать, что вышло'
        elif sum(m['role'] == 'user' for m in b['messages']) > 1: s = 'Понял уточнение, всё уже учтено.'
        else: s = WORK[min(n, len(WORK) - 1)]
        text = ''
        if isinstance(s, tuple): text, s = s
        if callable(s): s = s(d)
        time.sleep(0.8)
        msg = {'role': 'assistant', 'content': text}
        if isinstance(s, str): msg['content'] = s
        else:
            a = s['args']; req = names[s['name']]['parameters'].get('required', [])
            if 'security_risk' in names[s['name']]['parameters']['properties']: a = {'security_risk': 'LOW', **a}
            else: a = {k: v for k, v in a.items() if k != 'security_risk'}
            if 'summary' in names[s['name']]['parameters']['properties']: a = {**a, 'summary': 'шаг'}
            msg['tool_calls'] = [{'id': f'call_{time.time_ns()}', 'type': 'function', 'function': {'name': s['name'], 'arguments': json.dumps(a, ensure_ascii=False)}}]
        r = {'id': 'x', 'object': 'chat.completion', 'created': 1, 'model': b['model'], 'choices': [{'index': 0, 'message': msg, 'finish_reason': 'tool_calls' if 'tool_calls' in msg else 'stop'}], 'usage': {'prompt_tokens': 1000, 'completion_tokens': 50, 'total_tokens': 1050}}
        self.out(200, r)
ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
