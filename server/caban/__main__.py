"""Два сервера в одном процессе: сайт только для туннеля, шлюз только для песочницы."""
import asyncio
import os
import socket

import uvicorn

from . import app, boxes, gate


def listen(at):
    host, port = at.rsplit(':', 1)
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    if hasattr(socket, 'IPPROTO_IP') and os.name == 'posix':
        s.setsockopt(socket.IPPROTO_IP, 15, 1)  # IP_FREEBIND: адрес моста появляется вместе с песочницей
    s.bind((host, int(port)))
    return s


async def main():
    make = lambda a: uvicorn.Server(uvicorn.Config(a, access_log=False, log_level='warning', timeout_graceful_shutdown=3))
    await asyncio.gather(make(app.app).serve([listen(os.environ.get('CABAN_LISTEN', '127.0.0.1:8770'))]),
                         make(gate.app).serve([listen(f'10.89.10{s}.1:8772') for s in range(1, boxes.SLOTS + 1)]))


asyncio.run(main())
