import importlib.util
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('create_release', ROOT / 'scripts/create-release.py')
RELEASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RELEASE)


class ReleaseTests(unittest.TestCase):
    def test_invalid_version_cannot_escape_release_directory(self):
        for version in ('../secret', '/tmp/release', 'release with spaces', 'x' * 65):
            with self.subTest(version=version), self.assertRaises(ValueError):
                RELEASE.create_release(version)

    def fixture(self, temp):
        root = Path(temp) / 'editor'
        game = Path(temp) / 'game'
        for directory in ('docker', 'scripts'):
            (root / directory).mkdir(parents=True, exist_ok=True)
        for name in ('docker/Dockerfile.release', 'docker/nginx.conf', 'compose.yaml', 'deploy.sh', '.env.example', 'DEPLOYMENT.md'):
            (root / name).write_text('fixture\n', encoding='utf-8')
        (root / 'compose.override.yaml').write_text('source-only build context', encoding='utf-8')
        (game / 'node_modules/esbuild/lib').mkdir(parents=True)
        (game / 'node_modules/esbuild/lib/main.js').write_text('fixture', encoding='utf-8')
        return root, game

    def test_release_preserves_version_and_does_not_ship_source_build_override(self):
        with tempfile.TemporaryDirectory() as temp:
            root, game = self.fixture(temp)

            def run(executable, *args, capture=False):
                if capture:
                    return 'current-source-hash'
                if '--output' in args:
                    site = Path(args[args.index('--output') + 1])
                    site.mkdir(parents=True)
                    (site / 'build-info.json').write_text(json.dumps({'source_sha256': 'current-source-hash'}), encoding='utf-8')

            with patch.object(RELEASE, 'ROOT', root), patch.object(RELEASE, 'GAME', game), patch.object(RELEASE, 'find_node', return_value='node'), patch.object(RELEASE, 'run_node', side_effect=run):
                archive = RELEASE.create_release('v-test')
                with tarfile.open(archive) as bundle:
                    names = bundle.getnames()
                self.assertIn('pony-town-sprite-editor-v-test/Dockerfile', names)
                self.assertNotIn('pony-town-sprite-editor-v-test/compose.override.yaml', names)
                self.assertTrue(Path(str(archive) + '.sha256').is_file())
                self.assertIn('EDITOR_IMAGE=pony-town-sprite-editor:v-test', (archive.parent / 'pony-town-sprite-editor-v-test/.env').read_text(encoding='utf-8'))
                with self.assertRaises(FileExistsError):
                    RELEASE.create_release('v-test')

    def test_failed_fresh_build_does_not_publish_an_archive(self):
        with tempfile.TemporaryDirectory() as temp:
            root, game = self.fixture(temp)

            def run(executable, *args, capture=False):
                if capture:
                    return 'current-source-hash'
                raise subprocess.CalledProcessError(1, ['node', 'build'])

            with patch.object(RELEASE, 'ROOT', root), patch.object(RELEASE, 'GAME', game), patch.object(RELEASE, 'find_node', return_value='node'), patch.object(RELEASE, 'run_node', side_effect=run):
                with self.assertRaises(subprocess.CalledProcessError):
                    RELEASE.create_release('failed')
                self.assertFalse((root / 'dist/pony-town-sprite-editor-failed.tar.gz').exists())

    def test_source_changed_during_build_does_not_publish_an_archive(self):
        with tempfile.TemporaryDirectory() as temp:
            root, game = self.fixture(temp)

            def run(executable, *args, capture=False):
                if capture:
                    return 'old-source-hash'
                if '--output' in args:
                    site = Path(args[args.index('--output') + 1])
                    site.mkdir(parents=True)
                    (site / 'build-info.json').write_text(json.dumps({'source_sha256': 'new-source-hash'}), encoding='utf-8')

            with patch.object(RELEASE, 'ROOT', root), patch.object(RELEASE, 'GAME', game), patch.object(RELEASE, 'find_node', return_value='node'), patch.object(RELEASE, 'run_node', side_effect=run):
                with self.assertRaisesRegex(RuntimeError, 'changed'):
                    RELEASE.create_release('changed')
                self.assertFalse((root / 'dist/pony-town-sprite-editor-changed.tar.gz').exists())


if __name__ == '__main__':
    unittest.main()
