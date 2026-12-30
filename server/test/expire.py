"""Срок жизни песочницы: 14 дней, предупреждение, ещё 7 дней, «Не удалять»."""
import asyncio, os, sys, tempfile, time
os.environ['CABAN_DATA'] = tempfile.mkdtemp(); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from caban import boxes, store
D, wiped = 86400, []
async def fake(n): wiped.append(n)
boxes.wipe = fake
def ok(n, c): print('ok  ' if c else 'FAIL', n)
boss, a = store.add_user('b@x.y', name='b', hash='', admin=True)['n'], store.add_user('a@x.y', name='a', hash='', admin=False, )['n']
for n in (boss, a): store.save({'id': f'{n}' * 10, 'n': n, 'created': 1, 'job': None})
ok('без песочницы срока нет', boxes.expires(store.user(a)) is None)
boxes.touch(a); boxes.touch(boss)
def age(n, d): store.set_user(n, used=time.time() - d * D); asyncio.run(boxes.sweep()); return boxes.expires(store.user(n))
ok('13 дней: молчим', age(a, 13) is None and not wiped)
left = age(a, 15); ok('15 дней: предупреждение, осталось 6', left and 5.9 < (left - time.time()) / D < 6.1 and not wiped)
ok('20 дней: ещё живо', age(a, 20.9) and not wiped)
store.set_user(a, used=time.time()); ok('«Не удалять»: отсчёт заново', boxes.expires(store.user(a)) is None)
age(a, 21.1); u = store.user(a); ok('21 день: песочница и задачи удалены, аккаунт жив', wiped == [a] and store.tasks(a) == [] and u['gone'] and not u['box'])
asyncio.run(boxes.sweep()); ok('второй раз не удаляет', wiped == [a])
age(boss, 99); ok('хозяина не трогаем', wiped == [a] and len(store.tasks(boss)) == 1)
os._exit(0) if False else None
