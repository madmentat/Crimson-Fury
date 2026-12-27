#!/usr/bin/env python3
"""Локальный HTTP-сервер Crimson Fury без кеширования.

Обычный `python3 -m http.server` не запрещает браузеру кешировать JS.
После обновления игры браузер мог смешать старые и новые файлы
(например, новый game.js со старым effects.js), из-за чего игровой цикл
падал на первом же кадре боя. Этот сервер отдаёт Cache-Control: no-store
и метку X-CrimsonFury-Server, по которой лаунчер понимает, что порт живой.
"""

import functools
import http.server
import os
import sys


class GameHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('X-CrimsonFury-Server', '1')
        super().end_headers()


class GameServer(http.server.ThreadingHTTPServer):
    # The browser loads hundreds of arena/fighter frames at once.
    # Default TCPServer backlog is only 5, which makes nginx's short
    # upstream connect timeout fail under that burst.
    request_queue_size = 256


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    bind = sys.argv[2] if len(sys.argv) > 2 else '127.0.0.1'
    game_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = functools.partial(GameHandler, directory=game_dir)
    server = GameServer((bind, port), handler)
    print('Crimson Fury server: http://%s:%d/ (no-store)' % (bind, port), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
