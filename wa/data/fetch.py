# FETCHING THE SOURCES. Every script here gets its source files through fetch(url): each is downloaded once into a
# cache folder outside the repo ($WA_CACHE, else ~/.cache/wa-map) and read from there afterwards, so a script can be
# run again without the network. Two scripts asking for the same file at once is safe: a download goes to a name of
# its own and is moved into place whole. One file at a time, with a pause and another try when the network refuses.
import hashlib
import os
import pathlib
import time
import urllib.request
import zipfile

CACHE = pathlib.Path(os.environ.get('WA_CACHE') or (pathlib.Path.home() / '.cache' / 'wa-map'))


def fetch(url, name=None, tries=5):
    """the local path of `url`'s file, downloading it first if the cache has not got it"""
    CACHE.mkdir(parents=True, exist_ok=True)
    name = name or (hashlib.sha1(url.encode()).hexdigest()[:8] + '-' + url.split('?')[0].rstrip('/').split('/')[-1])
    path = CACHE / name
    if path.exists() and path.stat().st_size > 0:
        return path
    part = CACHE / f'{name}.{os.getpid()}.part'
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'wa-map-data/1.0'})
            with urllib.request.urlopen(req, timeout=120) as r, open(part, 'wb') as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            os.replace(part, path)
            return path
        except Exception as e:                           # a refusal or a dropped line: wait, then try again
            if part.exists():
                part.unlink()
            if attempt == tries - 1:
                raise RuntimeError(f'could not fetch {url}: {e}') from e
            time.sleep(3 * (attempt + 1))


def unzip(path):
    """a fetched zip opened out beside itself (once); the folder's path"""
    out = path.with_suffix('.d')
    if not out.exists():
        tmp = path.with_suffix(f'.{os.getpid()}.tmp')
        with zipfile.ZipFile(path) as z:
            z.extractall(tmp)
        try:
            os.replace(tmp, out)
        except OSError:                                  # another script opened it first
            pass
    return out
