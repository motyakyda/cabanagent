"""Запускается внутри песочницы вместо `python -m openhands.agent_server`.
Добавляет браузеру предпросмотр: после каждого действия снимок страницы и место, куда агент нажал."""
import base64
import fcntl
import runpy
from pathlib import Path

from openhands.tools.browser_use import impl

SILENT = ('BrowserGetContentAction', 'BrowserListTabsAction', 'BrowserGetStorageAction', 'BrowserSetStorageAction',
          'BrowserStartRecordingAction', 'BrowserStopRecordingAction')
init, execute = impl.BrowserToolExecutor.__init__, impl.BrowserToolExecutor._execute_action


PROFILE = Path.home() / '.config' / 'caban-browser'  # свой у каждого пользователя: лежит на его диске
held = []


def profile():
    """Постоянный профиль достаётся первому браузеру; второму одновременному остаётся разовый."""
    try:
        name = (PROFILE / 'active').read_text().strip()
    except OSError:
        name = 'main'
    path = PROFILE / (name if name.isalnum() else 'main')
    path.mkdir(parents=True, exist_ok=True)
    lock = open(PROFILE / f'{path.name}.lock', 'w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock.close()
        return None
    held.append(lock)
    for stale in path.glob('Singleton*'):  # остаётся после выключения песочницы и не даёт открыть профиль
        stale.unlink(missing_ok=True)
    return str(path)


def setup(self, *a, **k):
    if path := profile():
        k.setdefault('user_data_dir', path)
    # Песочница и так изолирована контейнером, а своя песочница Chromium в нём не запускается.
    k.setdefault('chromium_sandbox', False)
    k.setdefault('enable_default_extensions', False)  # иначе при старте качает расширения из интернета
    init(self, *a, **k)


async def point(session, index):
    """Середина элемента в долях видимого окна."""
    node = await session.get_dom_element_by_index(index)
    box = node and node.absolute_position
    if not box:
        return None
    cdp = await session.get_or_create_cdp_session()
    view = (await cdp.cdp_client.send.Page.getLayoutMetrics(session_id=cdp.session_id))['cssVisualViewport']
    x = (box.x + box.width / 2 - view['pageX']) / view['clientWidth']
    y = (box.y + box.height / 2 - view['pageY']) / view['clientHeight']
    return min(max(x, 0), 1), min(max(y, 0), 1)


async def run(self, action):
    name, at = type(action).__name__, None
    if name in ('BrowserClickAction', 'BrowserTypeAction') and self._initialized:
        try:
            at = await point(self._server.browser_session, action.index)
        except Exception as e:
            print('cursor', repr(e), flush=True)
    seen = await execute(self, action)
    if name in SILENT or not self._initialized or seen.is_error:
        return seen
    try:
        session = self._server.browser_session
        shot = seen.screenshot_data or base64.b64encode(await session.take_screenshot(format='jpeg', quality=55)).decode()
        text = seen.text + (f'\n[caban-cursor:{at[0]:.3f},{at[1]:.3f}]' if at else '')
        url = await session.get_current_page_url()
        return impl_observation().from_text(text=f'{text}\n[caban-url:{url}]', is_error=False, screenshot_data=shot, full_output_save_dir=self.full_output_save_dir)
    except Exception as e:
        print('preview', repr(e), flush=True)
        return seen


def impl_observation():
    from openhands.tools.browser_use.definition import BrowserObservation
    return BrowserObservation


impl.BrowserToolExecutor.__init__ = setup
impl.BrowserToolExecutor._execute_action = run
runpy.run_module('openhands.agent_server', run_name='__main__', alter_sys=True)
