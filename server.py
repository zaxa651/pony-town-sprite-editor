"""Local editor server. The game directory is read-only; only named assets are exposed.

The game is read from ../game, or from GAME_PROJECT_PATH in the environment or .env.
"""
from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer
from urllib.parse import urlsplit
from game_catalog import catalog
import json
import webbrowser
import os
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent


def configured_game():
    value = os.environ.get('GAME_PROJECT_PATH', '').strip()
    if not value and (ROOT / '.env').is_file():
        match = re.search(r'^\s*GAME_PROJECT_PATH\s*=\s*(.+?)\s*$', (ROOT / '.env').read_text(encoding='utf-8-sig'), re.M)
        value = match[1].strip('\'"') if match else ''
    return (ROOT / value).resolve() if value else ROOT.parent / 'game'


GAME = configured_game()
ASSETS = {
    'sprites.ts': GAME / 'packages/game-core/src/generated/sprites.ts',
    **{name: GAME / 'assets/images' / name for name in ('pony.png', 'pony2.png', 'pony2a.png')},
}


def prepare_engine():
    """Rebuild the adapter from the local game using its existing dependencies."""
    if not (GAME / 'node_modules/esbuild/lib/main.js').is_file():
        print('Using the saved game renderer bundle (game build dependencies are unavailable).', flush=True)
        return
    nvm_root = Path(os.environ.get('LOCALAPPDATA', '')) / 'Author Software/nvm/installs'
    nodes = sorted(nvm_root.glob('v*/node.exe'), key=lambda p: tuple(int(n) for n in p.parent.name.removeprefix('v').split('.') if n.isdigit()), reverse=True)
    executable = str(nodes[0]) if nodes else shutil.which('node')
    if not executable:
        print('Using the saved game renderer bundle (Node.js is unavailable).', flush=True)
        return
    result = subprocess.run([executable, str(ROOT / 'scripts/build-engine-preview.cjs')], cwd=ROOT,
                            env={**os.environ, 'GAME_PROJECT_PATH': str(GAME)}, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
    print(result.stdout.strip() if result.returncode == 0 else 'Game preview build failed; using the saved bundle.\n' + result.stderr[-1500:], flush=True)


class EditorHandler(SimpleHTTPRequestHandler):
    def send_response(self, code, message=None):
        self._cache_header = False
        super().send_response(code, message)

    def send_header(self, keyword, value):
        if keyword.lower() == 'cache-control':
            self._cache_header = True
        super().send_header(keyword, value)

    def end_headers(self):
        # Without this browsers may keep an old editor.js next to a new page.
        if not getattr(self, '_cache_header', False):
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith('/game-assets/'):
            name = path.removeprefix('/game-assets/')
            if name == 'entities.json':
                source = GAME / 'packages/game-core/src/common/entities.ts'
                data = catalog(source.read_text(encoding='utf-8')) if source.is_file() else []
                contents = json.dumps(data, ensure_ascii=True).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Length', str(len(contents)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(contents)
                return
            target = ASSETS.get(name)
            if target is None:
                self.send_error(404)
                return
            if not target.is_file():
                target = ROOT / 'praca' / name
            if not target.is_file():
                self.send_error(404)
                return
            contents = target.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; charset=utf-8' if name.endswith('.ts') else 'image/png')
            self.send_header('Content-Length', str(len(contents)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(contents)
            return
        super().do_GET()


def main():
    parser = ArgumentParser()
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    try:
        prepare_engine()
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f'Using saved game renderer: {error}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(EditorHandler, directory=str(ROOT)))
    url = f'http://127.0.0.1:{server.server_port}/'
    print(f'Sprite Editor: {url}', flush=True)
    if not args.no_browser:
        Timer(0.4, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
