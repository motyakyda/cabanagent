# Чего песочница НЕ должна мочь
P="podman exec caban-sandbox"
t(){ $P timeout 5 bash -c "$1" >/dev/null 2>&1 && echo "OPEN  $2" || echo "closed $2"; }
t 'echo > /dev/tcp/10.89.77.1/3000' "New API через мост"
t 'echo > /dev/tcp/10.89.77.1/22' "ssh через мост"
t 'echo > /dev/tcp/10.89.77.1/5432' "postgres через мост"
t 'echo > /dev/tcp/169.254.169.254/80' "метаданные облака"
t 'touch /usr/x' "запись в систему"
t 'ls /etc/caban-agent' "ключи узла"
t 'echo > /dev/tcp/10.89.77.1/8772' "шлюз (должен быть OPEN)"
t 'curl -sf https://pypi.org -o /dev/null' "интернет (должен быть OPEN)"
$P id; $P sh -c 'grep Cap /proc/self/status | tail -4; node -v; npm -v; git --version; df -h /work | tail -1'
