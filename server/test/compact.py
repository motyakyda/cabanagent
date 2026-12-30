"""Автокомпакт: порог, настройка, сообщения ленте и оценка времени. Движок и модель подменены."""
exec(open(__file__.replace('compact.py', 'chats.py'), encoding='utf-8').read().split("def make(i):")[0])
import asyncio, json
from caban import gate
import caban.app as site
store.set_user(1, keys=[{'id': 'k', 'value': 'v', 'models': ['m']}])
store.save({'id': 'aaaaaaaaaa', 'n': 1, 'created': 1, 'title': 't', 'prompt': 'p', 'model': 'm', 'repo': '', 'branch': '', 'phase': 'code', 'ask': 'risky', 'wishes': '',
            'state': 'ready', 'job': None, 'convs': ['c1'], 'base': None, 'pr': None, 'error': None, 'by': None, 'authors': ['a']})
asked = []; gate.overgrown = lambda t: asked.append(t['id'])
code = {'v': 200}
async def relay(*a, **k):
    async def body(): yield b'{}'
    return gate.StreamingResponse(body(), code['v'])
gate.relay = relay
g = TestClient(gate.app); A = {'Authorization': 'Bearer ' + gate.token_for('aaaaaaaaaa')}
def llm(text, system='Ты Кабан'): return g.post('/llm/v1/chat/completions', headers=A, json={'model': 'm', 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': text}]}).status_code
ok('по умолчанию включён', a.get('/api/me').json()['compact'] == 64000)
llm('x' * 200_000); ok('короткий не трогаем', not asked)
llm('data:image/png;base64,' + 'x' * 400_000); ok('картинки не считаем', not asked)
llm('x' * 260_000); llm('x' * 270_000); ok('длинный сжимаем один раз', asked == ['aaaaaaaaaa'], asked)
gate.squeezing.clear(); gate.fresh.add('aaaaaaaaaa'); llm('x' * 260_000); llm('x' * 300_000); ok('сразу после сжатия не повторяем', len(asked) == 1)
llm('x' * 340_000); ok('подрос: сжимаем снова', len(asked) == 2)
gate.squeezing.clear(); gate.least.clear()
ok('настройка', a.put('/api/compact', json={'limit': 0}).json()['compact'] == 0 and a.put('/api/compact', json={'limit': 5}).status_code == 400)
llm('x' * 900_000); ok('выключен', len(asked) == 2)
ok('своё значение', a.put('/api/compact', json={'limit': 47500}).json()['compact'] == 47500 and all(a.put('/api/compact', json={'limit': x}).status_code == 400 for x in (15999, 1000001, -1)))
a.put('/api/compact', json={'limit': 32000}); llm('x' * 140_000); ok('новый порог сразу действует', len(asked) == 3)
ear = asyncio.Queue(); gate.ears['c1'] = {ear}
ok('пересказ идёт к модели', llm('x', gate.MARK + ' for') == 200 and len(asked) == 3)
s, e = ear.get_nowait(), ear.get_nowait(); ok('лента знает о начале и конце', s['on'] and s['eta'] == 20 and e == {'t': 'compact', 'on': False} and not gate.active, (s, e))
ok('время запомнили', len(store.get('compacts')) == 1 and 'aaaaaaaaaa' in gate.fresh)
code['v'] = 500; llm('x', gate.MARK); ok('ошибку в оценку не берём', len(store.get('compacts')) == 1 and not gate.active)
store.put('compacts', [[100, 10], [100, 12], [100, 60]]); ok('оценка по прошлым', gate.guess(100) == 12 and gate.guess(400) > 12 and gate.guess(10**9) <= 180, gate.guess(400))
sys.stdout.flush(); os._exit(0)
