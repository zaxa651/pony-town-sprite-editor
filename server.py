"""Local editor server. The game directory is read-only; only named assets are exposed.

Another game: python server.py <folder>, or GAME_PROJECT_PATH in the environment or .env.
Without either it takes ../game or the only game next to the editor, and asks on the first start.
"""
from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer
from urllib.parse import urlsplit
from game_catalog import catalog
import hashlib
import json
import mimetypes
import webbrowser
import os
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
DEFAULT_GAME = ROOT.parent / 'game'
SOURCES = ('packages/game-core/src', 'src/ts', 'src')
# Keep these lists in step with project-theme.js (tests/test_project.py compares them).
LOGOS = ('assets/images/logo-large.png', 'assets/images/logo.png', 'assets/images/logo.svg', 'public/images/logo-240.png',
         'public/images/logo.png', 'public/images/logo.svg', 'public/logo.svg', 'public/logo.png', 'assets/logo.svg', 'assets/logo.png', 'logo.svg', 'logo.png')
ICONS = ('favicons/favicon-194x194.png', 'favicons/android-chrome-192x192.png', 'favicons/apple-touch-icon.png', 'favicons/favicon-32x32.png',
         'favicons/favicon.ico', 'public/favicon.svg', 'public/favicon.png', 'public/favicon.ico', 'favicon.svg', 'favicon.png', 'favicon.ico')
STOCK_LOGO = '7c0ab7173052b4e837d8bcf4ca0d33a6f89b1bc218abfe3b4e6d98ff08c8d9d9'  # SHA-256 of the logo that keeps the hand-made style.
TITLES = (('favicons/manifest.json', 'name'), ('public/manifest.json', 'name'), ('package.json', 'name'))


def has_sprites(folder):
    return any((folder / source / 'generated/sprites.ts').is_file() for source in SOURCES)


def nearby_games():
    """Game projects in the folder that holds the editor."""
    try:
        return [folder for folder in sorted(ROOT.parent.iterdir()) if folder != ROOT and folder.is_dir() and has_sprites(folder)]
    except OSError:
        return []


def configured_game():
    value = os.environ.get('GAME_PROJECT_PATH', '').strip()
    if not value and (ROOT / '.env').is_file():
        match = re.search(r'^\s*GAME_PROJECT_PATH\s*=\s*(.+?)\s*$', (ROOT / '.env').read_text(encoding='utf-8-sig'), re.M)
        value = match[1].strip('\'"') if match else ''
    if value:
        return (ROOT / value).resolve()
    if not has_sprites(DEFAULT_GAME):
        found = nearby_games()
        if len(found) == 1:
            return found[0]
    return DEFAULT_GAME


def remember_game(folder):
    """Keep the chosen folder in .env (not in git), where Docker and release builds read it too."""
    env = ROOT / '.env'
    lines = env.read_text(encoding='utf-8-sig').splitlines() if env.is_file() else []
    lines = [line for line in lines if not re.match(r'\s*GAME_PROJECT_PATH\s*=', line)]
    env.write_text('\n'.join([*lines, f"GAME_PROJECT_PATH='{Path(folder).as_posix()}'"]) + '\n', encoding='utf-8', newline='\n')


def ask_game():
    """First start without a game: ask for its folder in the console."""
    found = nearby_games()
    print('\nПапка игры не найдена. / The game folder was not found.')
    for number, folder in enumerate(found, 1):
        print(f'  {number}. {folder}')
    print('Перетащите сюда папку игры или вставьте путь' + (', либо введите номер' if found else '') + '. Enter: выбрать на странице.')
    print('Drop the game folder here or paste its path' + (', or type a number' if found else '') + '. Enter: choose on the page.')
    while True:
        try:
            answer = input('> ').strip().strip('\'"')
        except (EOFError, KeyboardInterrupt):
            return None
        if not answer:
            return None
        folder = found[int(answer) - 1] if answer.isdecimal() and 0 < int(answer) <= len(found) else Path(answer).expanduser().resolve()
        if has_sprites(folder):
            return folder
        print(f'Нет generated/sprites.ts / generated/sprites.ts was not found: {folder}')


def use_game(folder):
    """Point every asset at one game project. Its files are only read."""
    global GAME, ASSETS, ENTITIES, ENGINE
    GAME = Path(folder)
    source = next((GAME / s for s in SOURCES if (GAME / s / 'generated/sprites.ts').is_file()), GAME / SOURCES[0])
    ENTITIES = source / 'common/entities.ts'
    ASSETS = {
        'sprites.ts': source / 'generated/sprites.ts',
        **{name: GAME / 'assets/images' / name for name in ('pony.png', 'pony2.png', 'pony2a.png')},
    }
    # Another game gets its own renderer file, so the default bundle stays intact.
    ENGINE = ROOT / 'generated/game-engine.js' if is_default() else ROOT / 'generated/projects' / (hashlib.sha256(str(GAME).lower().encode()).hexdigest()[:12] + '.js')


def build_tools(game):
    """A game with installed build tools: the open one, the configured one or a neighbour."""
    folders = (game, configured_game(), *nearby_games())
    return next((folder for folder in folders if (folder / 'node_modules/esbuild/lib/main.js').is_file()), None)


def is_default():
    return GAME.resolve() == DEFAULT_GAME.resolve()


use_game(configured_game())


def read_json(path):
    try:
        data = json.loads(path.read_text(encoding='utf-8-sig'))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def describe_project():
    """Title, logo and icon of the game. Same rules as describe() in project-theme.js."""
    def text(value):
        value = value.strip() if isinstance(value, str) else ''
        return '' if value.startswith('<') else value[:60]

    def find(own, known):
        if (isinstance(own, str) and re.search(r'\.(png|svg|webp|jpe?g|gif|ico)$', own, re.I)
                and not re.search(r'(^|[\\/])\.\.([\\/]|$)|^[\\/]|:', own) and (GAME / own).is_file()):
            return own
        return next((name for name in known if (GAME / name).is_file()), None)

    theme = read_json(GAME / 'editor-theme.json')
    title = text(theme.get('title')) or next(filter(None, (text(read_json(GAME / file).get(key)) for file, key in TITLES)), '') or text(GAME.name) or 'Проект'
    slug = re.sub(r'[\W_]+', '-', title.lower()).strip('-') or 'project'
    colors = theme.get('colors')
    return dict(id=slug, title=title, folder=text(GAME.name) or title, logo=find(theme.get('logo'), LOGOS), icon=find(theme.get('icon'), ICONS),
                colors=colors if isinstance(colors, dict) else {})


def project_response():
    info = describe_project()
    info['builtin'] = bool(info['logo']) and not info['colors'] and hashlib.sha256((GAME / info['logo']).read_bytes()).hexdigest() == STOCK_LOGO
    for kind in ('logo', 'icon'):
        if info[kind]:
            info[kind] = f'game-assets/project-{kind}{Path(info[kind]).suffix.lower()}'
    return info


def prepare_engine():
    """Rebuild the adapter from the local game using its existing dependencies."""
    fallback = 'Using the saved game renderer bundle' if ENGINE.is_file() else 'Live preview is off, sprites and collisions still work'
    tools = build_tools(GAME)
    if not tools:
        print(f'{fallback} (game build dependencies are unavailable).', flush=True)
        return
    nvm_root = Path(os.environ.get('LOCALAPPDATA', '')) / 'Author Software/nvm/installs'
    nodes = sorted(nvm_root.glob('v*/node.exe'), key=lambda p: tuple(int(n) for n in p.parent.name.removeprefix('v').split('.') if n.isdigit()), reverse=True)
    executable = str(nodes[0]) if nodes else shutil.which('node')
    if not executable:
        print(f'{fallback} (Node.js is unavailable).', flush=True)
        return
    result = subprocess.run([executable, str(ROOT / 'scripts/build-engine-preview.cjs')], cwd=ROOT,
                            env={**os.environ, 'GAME_PROJECT_PATH': str(GAME), 'GAME_MODULES_PATH': str(tools), 'ENGINE_OUTPUT': str(ENGINE)}, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
    print(result.stdout.strip() if result.returncode == 0 else f'Game preview build failed. {fallback}.\n' + result.stderr[-1500:], flush=True)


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

    def send_head(self):
        # .env, .git and other hidden files stay private.
        target, root = Path(self.translate_path(self.path)).resolve(), Path(self.directory).resolve()
        if not target.is_relative_to(root) or any(part.startswith('.') for part in target.relative_to(root).parts):
            self.send_error(404)
            return None
        return super().send_head()

    def send_bytes(self, contents, content_type):
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(contents)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(contents)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/generated/game-engine.js' and not (is_default() and ENGINE.is_file()):
            # The renderer is built on this computer. A game must not be drawn with the objects of another one.
            self.send_bytes(ENGINE.read_bytes() if ENGINE.is_file() else b'/* No renderer for this game. */', 'text/javascript; charset=utf-8')
            return
        if path == '/game-assets/project.json':
            if not GAME.is_dir():
                self.send_error(404)
                return
            self.send_bytes(json.dumps(project_response(), ensure_ascii=True).encode(), 'application/json; charset=utf-8')
            return
        image = re.fullmatch(r'/game-assets/project-(logo|icon)\.\w+', path)
        if image:
            name = describe_project()[image[1]]
            if not name:
                self.send_error(404)
                return
            self.send_bytes((GAME / name).read_bytes(), mimetypes.guess_type(name)[0] or 'image/x-icon')
            return
        if path.startswith('/game-assets/'):
            name = path.removeprefix('/game-assets/')
            if name == 'entities.json':
                data = catalog(ENTITIES.read_text(encoding='utf-8')) if ENTITIES.is_file() else []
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
            if not target.is_file() and is_default():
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
    parser.add_argument('project', nargs='?', help='folder of the game; ../game or the only game next to the editor by default')
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if args.project:
        folder = Path(args.project).resolve()
        if not folder.is_dir():
            parser.error(f'Project folder was not found: {folder}')
        first = not has_sprites(GAME) and has_sprites(folder)
        use_game(folder)
        if first:
            remember_game(folder)
    elif not has_sprites(GAME) and not (ROOT / 'praca/sprites.ts').is_file() and sys.stdin and sys.stdin.isatty():
        folder = ask_game()
        if folder:
            use_game(folder)
            remember_game(folder)
    if not ASSETS['sprites.ts'].is_file():
        print(f'generated/sprites.ts was not found in {GAME}. Choose the project folder on the page.', flush=True)
    try:
        prepare_engine()
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f'Using saved game renderer: {error}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(EditorHandler, directory=str(ROOT)))
    url = f'http://127.0.0.1:{server.server_port}/'
    print(f'{describe_project()["title"]} · Collision Editor: {url}', flush=True)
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
