# Временный сервер на отдельной базе и с поддельной моделью. stage.sh up | down
[ -e /var/lib/caban-agent/caban.db ] && { echo "Здесь есть настоящие данные, тест не запускаю"; exit 1; }
if [ "$1" = down ]; then systemctl stop caban-stage caban-fake 'caban-box@*'; for i in $(ls /var/lib/caban-boxes 2>/dev/null | tr -dc '0-9\n'); do deploy/box.py wipe $i; done; rm -rf /run/caban-stage; exit; fi
systemctl stop caban-stage caban-fake caban-agent 2>/dev/null
rm -rf /run/caban-stage; install -d -m 700 -o caban-agent /run/caban-stage
systemd-run -q --unit=caban-fake -p User=caban-agent python3 /opt/caban-agent/test/fake_llm.py 9911
systemd-run -q --unit=caban-stage -p User=caban-agent -p WorkingDirectory=/opt/caban-agent -p EnvironmentFile=/etc/caban-agent/agent.env -E PYTHONUNBUFFERED=1 -p "ExecSearchPath=/usr/bin" \
  env PYTHONUNBUFFERED=1 CABAN_DATA=/run/caban-stage CABAN_MODELS_URL=http://127.0.0.1:9911 CABAN_HTTPS=0 /opt/caban-agent/venv/bin/python -m caban
sleep 3; systemctl is-active caban-stage caban-fake
