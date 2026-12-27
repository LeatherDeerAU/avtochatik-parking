"""Verify the SHA list, CRC and component policy before a clean extraction.

Run from the candidate directory. The output must be a new direct child of
the directory containing the two archives. No existing files are replaced.
"""
import json
import re
import sys
import tarfile
import zipfile
from hashlib import sha256
from pathlib import Path, PurePosixPath

BASE=Path(__file__).resolve().parents[2] / 'outputs' / 'v2'
kind,label=sys.argv[1:3]
if kind not in ('game','sources') or not re.fullmatch('[a-z0-9_][a-z0-9_-]*',label):
    raise ValueError('Specify game or sources, then a fresh directory name')
sources=kind=='sources'
manifest=json.loads((BASE/('sources.json.checksums' if sources else 'package.json.checksums')).read_text())
filename='sources-v2.tgz' if sources else 'avtochatik-v2.zip'
assert manifest['file']==filename
archive=BASE/filename
assert archive.resolve()==archive
assert archive.stat().st_size==manifest['bytes']
assert sha256(archive.read_bytes()).hexdigest()==manifest['sha256']
result=BASE/label
result.mkdir()
prefix='sources-v2/candidate/' if sources else 'avtochatik-v2/'
seen=set()
def place(name,content):
    p=PurePosixPath(name)
    if not name.startswith(prefix) or '\\' in name or p.is_absolute() or p.as_posix()!=name or any(part.startswith('.') for part in p.parts):
        raise ValueError(name)
    rel=name[len(prefix):]
    if rel.startswith('server/data/') or ('/__review' in name and not (sources and rel=='dist/__review.html')) or p.suffix.lower() in ['.db','.sqlite','.pem','.key']:
        raise ValueError(name)
    if not sources:
        if rel.split('/')[0] not in ['dist','server','data','START.md','CITY-DATA.md','CITY-SOURCES.md']:
            raise ValueError(name)
        if rel.startswith('dist/') and p.suffix in ['.js','.html','.css'] and (b'__review' in content or b'window.lab=' in content):
            raise ValueError(name)
    if 'node_modules' in p.parts and not rel.startswith('server/node_modules/ws/'):
        raise ValueError(name)
    assert name not in seen and sha256(content).hexdigest()==manifest['files'][name],name
    seen.add(name)
    dst=result/p
    dst.parent.mkdir(exist_ok=True,parents=True)
    with dst.open('xb') as f:
        f.write(content)
    if p.suffix=='.sh':
        dst.chmod(0o755)
    assert sha256(dst.read_bytes()).hexdigest()==manifest['files'][name]
if sources:
    with tarfile.open(archive,'r:gz') as f:
        for member in f:
            assert member.isfile()
            place(member.name,f.extractfile(member).read())
else:
    with zipfile.ZipFile(archive) as f:
        assert f.testzip() is None
        for member in f.infolist():
            assert not member.is_dir() and (member.external_attr>>28)==8
            place(member.filename,f.read(member))
assert seen==set(manifest['files'])
core=result/prefix
assert all((core/f).is_file() for f in ('dist/world.js','server/main.ts','server/node_modules/ws/index.js','dist/index.html','START.md','data/survey.json'))
assert len(list((core/'dist/offroad/workers').glob('*.js')))==1
report=dict(archive=archive.name,sha256=manifest['sha256'],bytes=manifest['bytes'],files=len(seen),
    root=prefix,glb=len(list((core/'dist/assets').rglob('*.glb'))),ktx2=len(list((core/'dist/assets').rglob('*.ktx2'))),
    regions=len(list((core/'dist/assets/district').glob('r*.bin'))),zipCRC=None if sources else True,
    checked='digest each member and re-read after extraction')
print(json.dumps(report,indent=2))
(result/'verification.json').write_text(json.dumps(report,indent=2)+'\n')
