from functools import partial
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import server


class ProjectTests(unittest.TestCase):
    def setUp(self):
        self.previous = server.GAME
        self.temp = tempfile.TemporaryDirectory()
        self.game = Path(self.temp.name) / 'moon-harbor'

    def tearDown(self):
        server.use_game(self.previous)
        self.temp.cleanup()

    def write(self, name, data):
        target = self.game / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def test_known_file_lists_match_the_page(self):
        source = (ROOT / 'project-theme.js').read_text(encoding='utf-8')
        self.assertIn(f"const STOCK_LOGO='{server.STOCK_LOGO}'", source)
        for name, values in (('SOURCES', server.SOURCES), ('LOGOS', server.LOGOS), ('ICONS', server.ICONS), ('TITLES', server.TITLES)):
            line = next(x for x in source.splitlines() if x.strip().startswith(f'const {name}='))
            self.assertEqual(json.loads(line.split('=', 1)[1].split(';')[0].replace("'", '"')), json.loads(json.dumps(values)))

    def test_game_is_found_next_to_the_editor_or_asked_once(self):
        folder = Path(self.temp.name)
        root = folder / 'editor'
        root.mkdir()
        with patch.object(server, 'ROOT', root), patch.object(server, 'DEFAULT_GAME', folder / 'game'), patch.dict('os.environ', {'GAME_PROJECT_PATH': ''}):
            self.assertEqual(server.configured_game(), folder / 'game')
            self.write('src/generated/sprites.ts', b'// moon')
            self.assertEqual(server.configured_game(), self.game)
            other = folder / 'Другая игра'
            (other / 'src/ts/generated').mkdir(parents=True)
            (other / 'src/ts/generated/sprites.ts').write_text('// other', encoding='utf-8')
            self.assertEqual(server.configured_game(), folder / 'game')
            with patch('builtins.print'):
                with patch('builtins.input', side_effect=['nowhere', f'"{other}"']):
                    self.assertEqual(server.ask_game(), other.resolve())
                with patch('builtins.input', side_effect=['9', '1']):
                    self.assertEqual(server.ask_game(), self.game)
                with patch('builtins.input', side_effect=['']):
                    self.assertIsNone(server.ask_game())
            (root / '.env').write_text('EDITOR_PORT=8080\nGAME_PROJECT_PATH=../old\n', encoding='utf-8')
            server.remember_game(other)
            self.assertEqual(server.configured_game(), other.resolve())
            self.assertEqual((root / '.env').read_text(encoding='utf-8').count('GAME_PROJECT_PATH'), 1)
            self.assertIn('EDITOR_PORT=8080', (root / '.env').read_text(encoding='utf-8'))

    def test_hidden_files_are_not_served(self):
        self.write('.env', b'TUNNEL_TOKEN=private')
        self.write('.git/config', b'private')
        self.write('page.html', b'page')
        web = ThreadingHTTPServer(('127.0.0.1', 0), partial(server.EditorHandler, directory=str(self.game)))
        threading.Thread(target=web.serve_forever, daemon=True).start()
        try:
            address = f'http://127.0.0.1:{web.server_port}/'
            self.assertEqual(urlopen(address + 'page.html').read(), b'page')
            for path in ('.env', '%2eenv', '.git/config', '.git/', 'x/../.env', './/.env'):
                with self.subTest(path=path), self.assertRaises(HTTPError):
                    urlopen(address + path)
        finally:
            web.shutdown()
            web.server_close()

    def test_other_project_is_served_without_files_of_another_game_or_configuration(self):
        self.write('src/ts/generated/sprites.ts', b'// moon')
        self.write('favicons/manifest.json', b'\xef\xbb\xbf{"name":"Moon Harbor"}')
        self.write('config.json', b'{"title":"private","secret":"private"}')
        self.write('assets/images/logo.png', b'logo')
        self.write('editor-theme.json', b'{"icon":"../outside.png","colors":{"accent":"#3366ff"}}')
        server.use_game(self.game)
        web = ThreadingHTTPServer(('127.0.0.1', 0), server.EditorHandler)
        threading.Thread(target=web.serve_forever, daemon=True).start()
        try:
            get = lambda path: urlopen(f'http://127.0.0.1:{web.server_port}/{path}').read()
            info = json.loads(get('game-assets/project.json'))
            self.assertEqual(info, dict(id='moon-harbor', title='Moon Harbor', folder='moon-harbor', logo='game-assets/project-logo.png',
                                        icon=None, colors={'accent': '#3366ff'}, builtin=False))
            self.assertEqual(get(info['logo']), b'logo')
            self.assertEqual(get('game-assets/sprites.ts'), b'// moon')
            self.assertLess(len(get('generated/game-engine.js')), 200)
            for path in ('game-assets/project-icon.png', 'game-assets/config.json', 'game-assets/pony.png'):
                with self.assertRaises(HTTPError):
                    get(path)
        finally:
            web.shutdown()
            web.server_close()


if __name__ == '__main__':
    unittest.main()
