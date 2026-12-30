"""Автокомпакт: порог, настройка, сообщения ленте и оценка времени. Движок и модель подменены."""
exec(open(__file__.replace('compact.py', 'chats.py'), encoding='utf-8').read().split("def make(i):")[0])
import asyncio, json
from caban import gate
import caban.app as site
store.set_user(1, keys=[{'id': 'k', 'value': 'v', 'models': ['m']}])
store.save({'id': 'aaaaaaaaaa', 'n': 1, 'created': 1, 'title': 't', 'prompt': 'p', 'model': 'm', 'repo': '', 'branch': '', 'phase': 'code', 'ask': 'risky', 'wishes': '',
            'state': 'ready', 'job': None, 'convs': ['c1'], 'base': None, 'pr': None, 'error': None, 'by': None, 'authors': ['a']})
zeros = []; gate.squeezed = lambda t: zeros.append(t['id'])
asked = []; gate.overgrown = lambda t: asked.append(t['id'])
code = {'v': 200, 'cut': False, 'plain': False}; sent = []
def sse(**d): return ('data: ' + json.dumps({'id': 'x', 'created': 1, 'model': 'm', 'choices': [{'index': 0, **d}]}, ensure_ascii=False) + '\n\n').encode()
async def relay(method, url, headers, body, params=None):
    sent.append(json.loads(body))
    async def out():
        if code.get('full'): yield json.dumps({'error': {'message': code['full']}}).encode(); return
        if not sent[-1].get('stream') and code.get('n') is not None and code['v'] == 200: yield json.dumps({'usage': {'prompt_tokens': code['n'], 'completion_tokens': 0}}).encode(); return
        if code['v'] != 200 or code['plain'] or not sent[-1].get('stream'): yield b'{}'; return
        all = sse(delta={'reasoning_content': 'думаю'}) + sse(delta={'content': 'Пере'}) + sse(delta={'content': 'сказ'}) + (b'' if code['cut'] else sse(delta={}, finish_reason='stop') + b'data: {"choices":[],"usage":{"total_tokens":7}}\n\ndata: [DONE]\n\n')
        for i in range(0, len(all), 37): yield all[i:i + 37]  # режем где попало, даже посреди буквы
    return gate.StreamingResponse(out(), 400 if code.get('full') else code['v'], {'content-type': 'text/event-stream' if sent[-1].get('stream') and not code['plain'] else 'application/json'})
gate.relay = relay
g = TestClient(gate.app); A = {'Authorization': 'Bearer ' + gate.token_for('aaaaaaaaaa')}
def llm(n, text='x'):
    code['n'] = n
    return g.post('/llm/v1/chat/completions', headers=A, json={'model': 'm', 'messages': [{'role': 'system', 'content': 'Ты Кабан'}, {'role': 'user', 'content': text}]})
ok('по умолчанию включён', a.get('/api/me').json()['compact'] == 64000)
llm(50_000); ok('короткий не трогаем', not asked and store.task('aaaaaaaaaa')['size'] == 50_000)
llm(65_000); llm(67_000); ok('длинный сжимаем один раз', asked == ['aaaaaaaaaa'], asked)
gate.squeezing.clear(); gate.fresh.add('aaaaaaaaaa'); llm(65_000); llm(75_000); ok('сразу после сжатия не повторяем', len(asked) == 1)
llm(85_000); ok('подрос: сжимаем снова', len(asked) == 2)
gate.squeezing.clear(); gate.least.clear()
llm(0, 'data:image/png;base64,' + 'x' * 400_000); ok('без счёта от модели прикидываем, картинки не считаем', len(asked) == 2 and store.task('aaaaaaaaaa')['size'] < 1000)
ok('настройка', a.put('/api/compact', json={'limit': 0}).json()['compact'] == 0 and a.put('/api/compact', json={'limit': 5}).status_code == 400)
llm(700_000); ok('выключен', len(asked) == 2)
llm(810_000); ok('у края контекста сжимаем всегда', len(asked) == 3); gate.squeezing.clear()
ok('своё значение', a.put('/api/compact', json={'limit': 47500}).json()['compact'] == 47500 and all(a.put('/api/compact', json={'limit': x}).status_code == 400 for x in (15999, 800001, -1)))
a.put('/api/compact', json={'limit': 32000}); llm(33_000); ok('новый порог сразу действует', len(asked) == 4); gate.squeezing.clear()
a.put('/api/compact', json={'limit': 0}); code['full'] = "This model's maximum context length is 131072 tokens"; llm(1); code['full'] = ''
ok('узнали настоящий контекст модели', gate.edge('m') == int(131072 * 0.8)); llm(110_000); ok('и сжимаем до его конца', len(asked) == 5)
ear = asyncio.Queue(); gate.ears['c1'] = {ear}
def retell(): return g.post('/llm/v1/chat/completions', headers=A, json={'model': 'm', 'messages': [{'role': 'system', 'content': gate.MARK + ' for'}, {'role': 'user', 'content': 'x'}]})
r = retell(); x = r.json()
ok('движок получает цельный ответ', x['choices'][0]['message']['content'] == 'Пересказ' and x['choices'][0]['message']['reasoning_content'] == 'думаю' and x['choices'][0]['finish_reason'] == 'stop' and x['usage'] == {'total_tokens': 7} and x['object'] == 'chat.completion', x)
ok('модель отвечает потоком, лишнего сжатия нет', sent[-1]['stream'] and len(asked) == 5)
got = []
while not ear.empty(): got.append(ear.get_nowait())
ok('лента знает о начале, ходе и конце', got[0]['on'] and got[0]['eta'] > 0 and got[1]['run'] == got[0]['run'] and got[-1] == {'t': 'compact', 'on': False} and not gate.active, got)
past = store.get('squeezes'); ok('замер записан', len(past) == 1 and past[0]['think'] == 5 and past[0]['text'] == 8 and 'aaaaaaaaaa' in gate.fresh, past)
ok('после сжатия счётчик начинается заново', zeros == ['aaaaaaaaaa'], zeros)
code['plain'] = True; ok('модель без потока тоже годится', retell().json() == {} and not gate.active); code['plain'] = False
code['v'] = 500; ok('ошибка доходит как есть', retell().status_code == 500 and not gate.active); code['v'] = 200
code['cut'] = True
try: retell(); cut = False
except Exception: cut = True
ok('обрыв не выдаём за готовый пересказ', cut and not gate.active and len(store.get('squeezes')) == 1)
ok('обрыв счётчик не сбрасывает', len(zeros) == 1)
site.light(store.task('aaaaaaaaaa')); ok('после сжатия размер на нуле', store.task('aaaaaaaaaa')['size'] == 0)
# /compact посреди работы не останавливает агента, а ждёт конца шага
called = []
async def call(n, method, path, *a, **k): called.append(path.rsplit('/', 1)[-1])
async def wake(n): return True
async def states(b, ids): return {i: 'running' for i in ids}
site.engine.call, site.engine.states, site.boxes.wake, site.boxes.awake = call, states, wake, lambda n: True
gate.squeezing.clear(); r = a.post('/api/tasks/aaaaaaaaaa/compact', json={})
import time; time.sleep(0.3)
ok('/compact во время работы', r.json() == {'later': True} and called == ['condense'], (r.text, called))
old = [{**gate.FIRST, 'model': 'm'}] * 5
q = gate.Squeeze(26000, 'm', old, 100); ok('начальная оценка', 70 < q.total(100) < 80, q.total(100))
q.add('think', 10, 103); q.add('think', 1990, 111); ok('модель вдвое быстрее: время меньше', q.total(111) < 55, q.total(111))
q.add('text', 10, 111.1); ok('раздумья кончились раньше: их больше не ждём', q.total(111.1) < 50, q.total(111.1))
sys.stdout.flush(); os._exit(0)
