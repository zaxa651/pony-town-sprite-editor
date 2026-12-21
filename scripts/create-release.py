"""Build a fresh game snapshot and a portable Docker/Cloudflare VPS release."""
from argparse import ArgumentParser
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import configured_game  # The same game as the local editor, including the path saved in .env.

GAME = configured_game().resolve()
os.environ['GAME_PROJECT_PATH'] = str(GAME)
os.environ['ENGINE_OUTPUT'] = str(ROOT / 'generated/projects/release.js')


def find_node():
    nvm = Path(os.environ.get('LOCALAPPDATA', '')) / 'Author Software/nvm/installs'
    installed = sorted(nvm.glob('v*/node.exe'), key=lambda p: tuple(int(n) for n in p.parent.name.removeprefix('v').split('.') if n.isdigit()), reverse=True)
    executable = str(installed[0]) if installed else shutil.which('node')
    if not executable:
        raise RuntimeError('Node.js is required to create a release. The VPS needs only Docker.')
    return executable


def run_node(executable, *args, capture=False):
    result = subprocess.run([executable, *map(str, args)], cwd=ROOT, check=True, text=True,
                            encoding='utf-8', capture_output=capture,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
    return result.stdout.strip() if capture else None


def create_release(version=None, destination=None):
    version = version or datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,63}', version):
        raise ValueError('Version must contain 1-64 letters, digits, dots, dashes or underscores.')
    if not any((folder / 'node_modules/esbuild/lib/main.js').is_file() for folder in (GAME, ROOT.parent / 'game')):
        raise RuntimeError('The game dependencies are missing. Install the game dependencies before building a release.')
    node = find_node()
    destination = Path(destination or ROOT / 'dist').resolve()
    directory = destination / f'pony-town-sprite-editor-{version}'
    archive = destination / f'{directory.name}.tar.gz'
    if directory.exists() or archive.exists():
        raise FileExistsError('Release already exists. Choose another --version; existing releases are preserved.')

    # Rebuild strictly: never fall back to yesterday's generated bundle.
    before = run_node(node, '-e', "console.log(require('./scripts/pack-site.cjs').sourceSnapshot().sha256)", capture=True)
    run_node(node, ROOT / 'scripts/build-engine-preview.cjs')
    directory.mkdir(parents=True)
    run_node(node, ROOT / 'scripts/pack-site.cjs', '--output', directory / 'site', '--version', version)
    manifest = json.loads((directory / 'site/build-info.json').read_text(encoding='utf-8'))
    if manifest['source_sha256'] != before:
        raise RuntimeError('Project files changed during the release build. No archive was published; run a new version.')
    copies = {
        ROOT / 'docker/Dockerfile.release': 'Dockerfile',
        ROOT / 'docker/nginx.conf': 'nginx.conf',
        ROOT / 'compose.yaml': 'compose.yaml',
        ROOT / 'deploy.sh': 'deploy.sh',
        ROOT / '.env.example': '.env.example',
        ROOT / 'DEPLOYMENT.md': 'README.md',
    }
    for source, name in copies.items():
        shutil.copyfile(source, directory / name)
    (directory / 'deploy.sh').chmod(0o755)
    (directory / '.env').write_text(f'EDITOR_IMAGE=pony-town-sprite-editor:{version.lower()}\nEDITOR_PLATFORM=linux/amd64\nEDITOR_PORT=8080\n', encoding='utf-8')
    # Only the allowlisted site is sent to the container build context.
    (directory / '.dockerignore').write_text('*\n!Dockerfile\n!nginx.conf\n!site/\n!site/**\n', encoding='utf-8')
    with tarfile.open(archive, 'x:gz') as bundle:
        bundle.add(directory, arcname=directory.name)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    Path(str(archive) + '.sha256').write_text(f'{digest}  {archive.name}\n', encoding='ascii')
    print(f'VPS release: {archive}', flush=True)
    print(f'Source SHA256: {manifest["source_sha256"]}', flush=True)
    print('Upload the archive, extract it and run: bash deploy.sh', flush=True)
    return archive


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--version', help='Release tag; defaults to the current UTC timestamp')
    parser.add_argument('--output', type=Path, help='Output directory (default: dist/)')
    args = parser.parse_args()
    try:
        create_release(args.version, args.output)
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        print(f'Release build failed: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
