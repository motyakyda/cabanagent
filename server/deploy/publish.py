"""Запускается на сервере 1: добавляет в сайт agent.cabanlabs.com дорогу к серверу агента. Повторный запуск безопасен."""
import re, shutil, subprocess, sys
p = '/etc/nginx/sites-available/agent.cabanlabs.com'
s = old = open(p, encoding='utf8').read()
block = '''    # agent-api
    location ~ ^/(api|p)/ {
        proxy_pass http://127.0.0.1:18770;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Connection "";
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;
        proxy_read_timeout 3600s;
        client_max_body_size 1m;
        error_page 502 504 = @agent_down;
    }
    location @agent_down { default_type application/json; return 503 '{"detail":"Сервер агента сейчас не отвечает"}'; }
    location = /index.html { add_header Cache-Control "no-cache"; add_header X-Robots-Tag "noindex, nofollow" always; add_header X-Frame-Options DENY always; }
'''
if '# agent-api' not in s:
    s = s.replace('    location /assets/', block + '    location /assets/', 1).replace('# Caban Agent: статичный макет. Бэкенда здесь нет.', '# Caban Agent: сайт отсюда, сервер агента на ноде 2 через caban-tunnel.')
upload = '''    # agent-upload
    location = /api/uploads {
        proxy_pass http://127.0.0.1:18770;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Connection "";
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 600s;
        client_max_body_size 26m;
    }
'''
if '# agent-upload' not in s:
    s = s.replace('    location /assets/', upload + '    location /assets/', 1)
if s != old:
    shutil.copy(p, '/root/agent-nginx.bak'); open(p, 'w', encoding='utf8').write(s)
    if subprocess.run(['nginx', '-t'], capture_output=True).returncode:
        shutil.copy('/root/agent-nginx.bak', p); sys.exit('nginx -t не прошёл, вернул как было')
    subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
print('PUBLISH-OK')
