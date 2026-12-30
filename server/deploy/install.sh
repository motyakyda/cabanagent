#!/bin/bash
# Ставит или обновляет Caban Agent на ноде 2. Повторный запуск безопасен: данные и ключи не трогает.
set -e
cd /opt/caban-agent
command -v gh >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends gh
id caban-agent >/dev/null 2>&1 || useradd --system --home /var/lib/caban-agent --shell /usr/sbin/nologin caban-agent
install -d -m 750 -g caban-agent /etc/caban-agent
[ -f /etc/caban-agent/box.key ] || (umask 077; openssl rand -hex 32 > /etc/caban-agent/box.key)
chgrp caban-agent /etc/caban-agent/box.key; chmod 640 /etc/caban-agent/box.key
printf 'CABAN_DATA=/var/lib/caban-agent\nCABAN_LISTEN=127.0.0.1:8770\nCABAN_MODELS_URL=http://127.0.0.1:3000\n' > /etc/caban-agent/agent.env
install -m 644 deploy/caban.nft deploy/caban-sandbox.apparmor /etc/caban-agent/
install -m 644 deploy/caban.rules /etc/polkit-1/rules.d/50-caban.rules
chmod 755 deploy/box.py
cp deploy/*.service deploy/*.slice /etc/systemd/system/
systemctl daemon-reload
for s in 1 2 3; do podman network exists caban$s || podman network create --subnet 10.89.10$s.0/24 --gateway 10.89.10$s.1 --interface-name caban$s --disable-dns caban$s >/dev/null; done
[ -d venv ] || python3 -m venv venv
venv/bin/pip install -q --disable-pip-version-check 'fastapi==0.*' 'uvicorn==0.*' 'httpx==0.*' 'websockets>=14'
systemctl enable -q caban-net caban-agent
systemctl restart caban-net
echo INSTALL-OK
