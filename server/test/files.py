"""Прикрепление файлов и /compact. Песочница подменена: проверяется только сайт."""
exec(open(__file__.replace('files.py', 'chats.py'), encoding='utf-8').read().split("def make(i):")[0])
from caban import files
from caban.app import perform
import asyncio
engine.call = None
async def call(n, method, path, timeout=60, **k):
    sent.append((method, path, k)); return [{'id': 'c1', 'execution_status': 'idle'}] if method == 'GET' else {}
async def sh(n, cmd, cwd=None, timeout=120): return 0, 'a.txt\n', ''
said = []
async def say(n, conv, text): said.append(text)
engine.call, engine.sh, engine.say = call, sh, say
def up(c, name, body): return c.post('/api/uploads', params={'name': name}, content=body)
r = up(a, '../../a.txt', b'one'); x = r.json(); ok('загрузка', r.status_code == 200 and x['name'] == 'a.txt' and x['size'] == 3, r.text)
ok('скрытое имя и путь чистятся', up(a, '..\\.env', b'1').json()['name'] == 'env')
ok('больше 25 МБ нельзя', up(a, 'big', b'0' * (25 * 2 ** 20 + 1)).status_code == 413 and len(list(files.home(1).iterdir())) == 2)
ok('чужой файл не взять', b.post('/api/tasks', json={'text': 'x', 'model': 'm', 'files': [x['id']]}).status_code == 400)
store.save({'id': 'aaaaaaaaaa', 'n': 1, 'created': 1, 'title': 't', 'prompt': 'p', 'model': 'm', 'repo': '', 'branch': '', 'phase': 'code', 'ask': 'risky', 'wishes': '',
            'state': 'ready', 'job': None, 'convs': ['c1'], 'base': None, 'pr': None, 'error': None, 'by': None, 'authors': ['a']})
u = '/api/tasks/aaaaaaaaaa'
ok('выдуманный файл', a.post(u + '/say', json={'files': ['../../etc']}).status_code == 400)
ok('пустое сообщение', a.post(u + '/say', json={'text': ' '}).status_code == 400)
r = a.post(u + '/say', json={'files': [x['id']]}); job = store.task('aaaaaaaaaa')['job']; ok('в очередь с файлом', r.status_code == 200 and job['files'] == [x['id']], r.text)
store.patch('aaaaaaaaaa', job=None); asyncio.run(perform(store.task('aaaaaaaaaa'), job))
ok('переехал под новым именем', said and said[-1] == 'Прикреплённые файлы:\n- uploads/a-2.txt' and not files.find(1, x['id']), (said, store.task('aaaaaaaaaa').get('error')))
store.patch('aaaaaaaaaa', state='setup'); ok('/compact рано', a.post(u + '/compact').status_code == 409); store.patch('aaaaaaaaaa', state='ready', job=None)
live['on'] = True
r = a.post(u + '/compact'); ok('/compact зовёт движок', r.status_code == 200 and sent[-1][1] == '/api/conversations/c1/condense', (r.text, sent[-1:]))
ok('чужой чат не сжать', b.post(u + '/compact').status_code == 404)
sys.stdout.flush(); os._exit(0)
