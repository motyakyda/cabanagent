"""Запускается в песочнице: читает архив из stdin и кладёт его в Google Drive кусками по адресу загрузки.
Токена здесь нет: адрес годится только для одного этого файла."""
import hashlib, json, sys, urllib.error, urllib.request

CHUNK = 8 * 1024 * 1024


class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None  # 308 у Google значит «жду следующий кусок»


def main(url, chunk=CHUNK):
    opener = urllib.request.build_opener(Stay)
    total, md5, part = 0, hashlib.md5(), sys.stdin.buffer.read(chunk)
    while True:
        after = sys.stdin.buffer.read(chunk)
        size = total + len(part) if not after else '*'
        req = urllib.request.Request(url, data=part, method='PUT', headers={'Content-Range': f'bytes {total}-{total + len(part) - 1}/{size}'})
        try:
            with opener.open(req, timeout=300) as r:
                status, body = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read()
        md5.update(part)
        total += len(part)
        if after:
            if status != 308:
                sys.exit(f'chunk {status}')
            part = after
            continue
        if status not in (200, 201):
            sys.exit(f'last {status}')
        print(json.dumps({'id': json.loads(body)['id'], 'md5': md5.hexdigest(), 'size': total}))
        return


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else CHUNK)
