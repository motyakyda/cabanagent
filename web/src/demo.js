// Пример для главной страницы.
const ctx = (o, n, s) => ({ o, n, s })
const add = (n, s) => ({ n, s, k: '+' })
const del = (o, s) => ({ o, s, k: '-' })

const auth = {
  id: 'auth',
  repo: 'shop-api',
  branch: 'fix/blank-token',
  plan: ['Прочитать api/auth.py и найти, где вызывается require_user', 'Написать тест на пустой токен и убедиться, что он падает', 'Поправить проверку', 'Прогнать все тесты'],
  title: 'Пустой токен проходит авторизацию',
  prompt: 'Запрос с пустым токеном проходит авторизацию. Почини и добавь тест.',
  files: [
    { path: 'tests/test_auth.py', plus: 6, minus: 0, lines: [
      ctx(31, 31, 'def test_missing_token_is_rejected():'),
      ctx(32, 32, '    with pytest.raises(Unauthorized):'),
      ctx(33, 33, '        require_user(None)'),
      add(34, ''), add(35, ''),
      add(36, '@pytest.mark.parametrize("token", ["", " "])'),
      add(37, 'def test_blank_token_is_rejected(token):'),
      add(38, '    with pytest.raises(Unauthorized):'),
      add(39, '        require_user(token)'),
    ] },
    { path: 'api/auth.py', plus: 1, minus: 1, lines: [
      ctx(14, 14, 'def require_user(token: str | None) -> User:'),
      ctx(15, 15, '    """Return the user or reject the request."""'),
      del(16, '    if token is None:'),
      add(16, '    if not (token or "").strip():'),
      ctx(17, 17, '        raise Unauthorized("token is required")'),
      ctx(18, 18, '    return sessions.load(token)'),
    ] },
  ],
  steps: [
    { t: 'read', label: 'api/auth.py', meta: '48 строк', ms: 2200 },
    { t: 'find', label: 'require_user', meta: '6 мест', ms: 3000 },
    { t: 'say', text: 'Проверка ловит только None. Пустая строка и пробел проходят дальше. Сначала закреплю это тестом.', ms: 2600 },
    { t: 'edit', file: 0, ms: 2600 },
    { t: 'run', cmd: 'pytest -q', bad: true, meta: '2 упали', out: ['............FF', 'FAILED tests/test_auth.py::test_blank_token_is_rejected[]', 'FAILED tests/test_auth.py::test_blank_token_is_rejected[ ]', '2 failed, 12 passed in 0.91s'], ms: 3400 },
    { t: 'say', text: 'Ошибка воспроизвелась. Меняю условие.', ms: 1300 },
    { t: 'edit', file: 1, ms: 2400 },
    { t: 'run', cmd: 'pytest -q', meta: '14 прошли', out: ['..............', '14 passed in 0.84s'], ms: 2800 },
    { t: 'say', text: 'Готово. Пустые токены теперь отклоняются с той же ошибкой, что и отсутствующие. Все 14 тестов проходят.', ms: 2400 },
  ],
}

const readme = {
  id: 'readme',
  done: true,
  repo: 'shop-api',
  branch: 'docs/local-run',
  title: 'Описать локальный запуск',
  prompt: 'Добавь в README, как запустить проект локально.',
  files: [{ path: 'README.md', plus: 4, minus: 1, lines: [
    ctx(7, 7, '## Запуск'), ctx(8, 8, ''), del(9, 'TODO'),
    add(9, '1. python -m venv .venv'), add(10, '2. pip install -r requirements.txt'),
    add(11, '3. cp .env.example .env'), add(12, '4. uvicorn api.main:app --reload'),
  ] }],
  steps: [
    { t: 'read', label: 'README.md', meta: '22 строки', ms: 1 },
    { t: 'read', label: 'requirements.txt', meta: '9 строк', ms: 1 },
    { t: 'edit', file: 0, ms: 1 },
    { t: 'run', cmd: 'python -c "import api.main"', meta: 'без ошибок', out: ['(нет вывода)'], ms: 1 },
    { t: 'say', text: 'Добавил четыре шага вместо TODO и проверил, что приложение импортируется.', ms: 1 },
  ],
}

export const sessions = [auth, readme]
