#!/usr/bin/python3
"""Песочница одного человека. Запускает systemd от root: box.py start 7-2 | stop 7-2 | wipe 7
7 это номер человека, 2 это место (сеть и порт). Диск, пользователи ядра, сеть и ключ у каждого свои."""
import hashlib, hmac, os, re, shutil, subprocess, sys
from pathlib import Path

IMAGE, DISKS, RUN = 'caban-sandbox:1.73.1-web', Path('/var/lib/caban-boxes'), Path('/run/caban-box')
SIZE = 1536 * 2**20          # диск человека
KEEP = 3 * 2**30             # столько места всегда остаётся серверу
act, arg = sys.argv[1:]
m = re.fullmatch(r'([1-9]\d{0,3})(?:-([1-3]))?', arg)
if not m or (act != 'wipe' and not m[2]):
    sys.exit('bad instance')
n, slot = int(m[1]), m[2]
sh = lambda *a, **k: subprocess.run(a, check=k.pop('check', True), **k)
img, mnt, name, env = DISKS / f'u{n}.img', Path(f'/srv/caban/u{n}'), f'caban-u{n}', RUN / f'u{n}.env'
key = lambda what: hmac.new(Path('/etc/caban-agent/box.key').read_bytes().strip(), f'{what}:{n}'.encode(), hashlib.sha256).hexdigest()


def down():
    sh('podman', 'rm', '-f', '-t', '10', name, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if os.path.ismount(mnt):
        sh('umount', mnt)
    env.unlink(missing_ok=True)


if act == 'stop':
    down()
elif act == 'wipe':
    down()
    img.unlink(missing_ok=True)
    if mnt.exists():
        mnt.rmdir()
elif act == 'start':
    down()
    DISKS.mkdir(mode=0o700, exist_ok=True)
    RUN.mkdir(mode=0o700, exist_ok=True)
    mnt.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(DISKS).free < KEEP + 3 * SIZE:
        sys.exit('disk is almost full')
    if not img.exists():
        new = img.with_suffix('.new')
        with open(new, 'wb') as f:
            f.truncate(SIZE)
        new.chmod(0o600)
        sh('mkfs.ext4', '-q', '-m', '0', new)
        new.rename(img)
    sh('mount', '-o', 'loop,nosuid,nodev,noatime', img, mnt)
    base = 1_000_000 + n * 65536
    for d in ('work', 'home', 'tmp'):
        if not (mnt / d).exists():
            (mnt / d).mkdir(mode=0o755)
            os.chown(mnt / d, base + 1000, base + 1000)
    fd = os.open(env, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with open(fd, 'w') as f:
        f.write('\n'.join([f'OH_SESSION_API_KEYS_0={key("engine")}', f'OH_SECRET_KEY={key("secret")}', 'OH_ENABLE_VSCODE=false', 'OH_MAX_CONCURRENT_RUNS=2',
                           'OH_CONVERSATIONS_PATH=/work/.engine/conversations', 'OH_WORKSPACE_PATH=/work/.engine/project', 'OH_BASH_EVENTS_DIR=/dev/shm/bash',  # не на диске: при полном диске очистка должна работать
                          
                           'OH_BASH_EVENTS_RETENTION_SECONDS=3600', 'OH_TELEMETRY_CONSENT=false']) + '\n')
    gate = f'10.89.{100 + int(slot)}.1'
    os.execvp('podman', ['podman', 'run', '--rm', '--name', name, '--log-driver=passthrough', '--cgroup-parent=caban.slice',
        '--uidmap', f'0:{base}:65536', '--gidmap', f'0:{base}:65536', '--read-only', '--cap-drop=all', '--security-opt=no-new-privileges',
        '--security-opt=apparmor=caban-sandbox', '--memory=1600m', '--memory-swap=1600m', '--pids-limit=1000', '--shm-size=256m', '--oom-score-adj=500',
        f'--network=caban{slot}', '--dns=1.1.1.1', '--dns=8.8.8.8', f'--add-host=gate:{gate}', '-p', f'127.0.0.1:{8780 + int(slot)}:8000',
        '-v', f'{mnt}/work:/work', '-v', f'{mnt}/home:/home/caban', '-v', f'{mnt}/tmp:/tmp', *(['-v', '/usr/bin/gh:/usr/local/bin/gh:ro'] if os.path.exists('/usr/bin/gh') else []), '-v', f'{Path(__file__).parent}/engine_entry.py:/opt/caban_entry.py:ro', '--env-file', str(env), IMAGE,
        '/opt/engine/bin/python', '/opt/caban_entry.py', '--host', '0.0.0.0', '--port', '8000'])
else:
    sys.exit('bad action')
