#!/usr/bin/env python3
"""Copy originals into an independent clone; commit AND push <= 1.7 GB at a time.
Default: read-only plan. --execute authorizes local copies, commits and pushes.
Files are stored at the root of terre_unione_fullw, NOT in full_width/.
"""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys

REMOTE = 'https://github.com/erasmdif/terre_unione_fullw.git'
MAX_BYTES = 1_700_000_000  # decimal GB, below the 2 GiB GitHub push cap
EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff'}


def git(folder, *args, check=True):
    result = subprocess.run(['git', '-C', str(folder), *args],
                            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if check and result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip())
    return result


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.digest()


def batches(files):
    result, current, size = [], [], 0
    for path in files:
        weight = path.stat().st_size
        if current and size + weight > MAX_BYTES:
            result.append(current)
            current, size = [], 0
        current.append(path)
        size += weight
    if current:
        result.append(current)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path, help='Existing full_width directory')
    parser.add_argument('--destination', required=True, type=Path, help='Separate clone directory')
    parser.add_argument('--execute', action='store_true', help='Actually copy, commit and push')
    args = parser.parse_args()
    source, destination = args.source.resolve(), args.destination.resolve()
    if not source.is_dir():
        raise RuntimeError('La cartella sorgente non esiste.')
    if destination == source or source in destination.parents or destination in source.parents:
        raise RuntimeError('Sorgente e destinazione devono essere cartelle separate, non annidate.')
    files = sorted((p for p in source.iterdir() if p.is_file() and p.suffix.lower() in EXTENSIONS),
                   key=lambda p: p.name)
    if not files:
        raise RuntimeError('Nessuna immagine nella radice della cartella sorgente.')
    invalid = [p for p in files if p.is_symlink() or p.stat().st_size >= 100_000_000]
    if invalid:
        raise RuntimeError('File non caricabili (link simbolici o >= 100 MB):\n' +
                           '\n'.join(str(p) for p in invalid))
    if any(p.is_dir() for p in source.iterdir()):
        print('NOTA: vengono caricate solo le immagini nella radice, non le sottocartelle.')

    if args.execute:
        if not (destination / '.git').is_dir():
            if destination.exists() and any(destination.iterdir()):
                raise RuntimeError('La destinazione esiste ma non è una clone vuota della nuova repo.')
            # Never initialize Git inside source: it may belong to the main site.
            subprocess.run(['git', 'clone', REMOTE, str(destination)], check=True)
        top = Path(git(destination, 'rev-parse', '--show-toplevel').stdout.strip()).resolve()
        if top != destination:
            raise RuntimeError('La destinazione non è la radice della propria repository.')
        for mode in [[], ['--push']]:
            url = git(destination, 'remote', 'get-url', *mode, 'origin').stdout.strip()
            if url.rstrip('/').removesuffix('.git') != REMOTE.removesuffix('.git'):
                raise RuntimeError('Remote inatteso: ' + url)
        if git(destination, 'status', '--porcelain').stdout.strip():
            raise RuntimeError('La clone di destinazione contiene modifiche. Controllarle prima di riprovare.')
        git(destination, 'fetch', 'origin')
        has_head = git(destination, 'rev-parse', '--verify', 'HEAD', check=False).returncode == 0
        remote_main = git(destination, 'rev-parse', '--verify', 'refs/remotes/origin/main', check=False).returncode == 0
        if not has_head:
            if remote_main:
                git(destination, 'switch', '-c', 'main', '--track', 'origin/main')
            else:
                git(destination, 'symbolic-ref', 'HEAD', 'refs/heads/main')
        else:
            if git(destination, 'branch', '--show-current').stdout.strip() != 'main':
                raise RuntimeError('La clone deve essere sul branch main.')
            if remote_main:
                if git(destination, 'rev-list', '--count', 'origin/main..HEAD').stdout.strip() != '0':
                    raise RuntimeError('Esistono commit locali non pubblicati. Eseguire prima nella clone: git push origin main')
                git(destination, 'merge', '--ff-only', 'origin/main')
            else:
                raise RuntimeError('Commit locali senza origin/main: controllare e pubblicarli prima di riprovare.')
        # Preflight identity before copying any file.
        git(destination, 'var', 'GIT_AUTHOR_IDENT')
        git(destination, 'var', 'GIT_COMMITTER_IDENT')
        files = [p for p in files if not (destination / p.name).is_file()
                 or p.stat().st_size != (destination / p.name).stat().st_size
                 or digest(p) != digest(destination / p.name)]

    groups = batches(files)
    print(f'{len(files)} immagini; {len(groups)} blocchi; massimo {MAX_BYTES:,} byte per blocco.', flush=True)
    for number, group in enumerate(groups, 1):
        weight = sum(p.stat().st_size for p in group)
        print(f'Blocco {number}/{len(groups)}: {len(group)} immagini, {weight / 1e9:.3f} GB', flush=True)
        if not args.execute:
            continue
        for path in group:
            shutil.copy2(path, destination / path.name)
        git(destination, 'add', '--', *(p.name for p in group))
        git(destination, 'commit', '-m', f'Full-width originals: batch {number}/{len(groups)}')
        print('Push in corso (attendere prima del blocco successivo)…', flush=True)
        # Stream progress; stop immediately on failure. Never accumulate pushes.
        subprocess.run(['git', '-C', str(destination), 'push', '--progress', '-u', 'origin', 'main'], check=True)
    if not args.execute:
        print('Solo simulazione: nessun file copiato, nessun commit/push. Aggiungere --execute per procedere.')
    else:
        print('Completato. Le immagini sorgenti non sono state modificate.')


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError) as error:
        print(f'ERRORE: {error}', file=sys.stderr)
        sys.exit(1)
