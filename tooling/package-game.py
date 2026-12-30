"""Build the allowlisted, self-contained Node 24 practice game, without club data."""
import argparse
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import re

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'outputs' / 'v2'
PREFIX = 'avtochatik-v2'
RIGS = 'swift-zc33s jimny-jb74 passat-gt golf-gt cayman-gt univ-gt pajero-h58a'.split()
ROUTES = ('benois brick coastline convoy deploy ferrum ford garage garden grove large metal neva '
          'northern parking peat rescue ridge shore small standup timber trophy').split()
FILES = {
    '': 'START.md CITY-DATA.md CITY-SOURCES.md data/survey.json',
    'dist': '''
        index.html route-map.html drive.css daily.css journey.css races.css style.css
        asset-path.js benois-architecture.js benois-campus.js benois.js building-plan.js
        campus-canopies.js campus-landmarks.js car-labels.js career.js courses.js
        daily.js directions.js district.js feodosiyskaya.js ferrum-architecture.js finish.js
        fleet-cars.js footprint-collision.js ghost.js handling.js imported-cars.js
        jimny-detail.js mission-sites.js mission-map.js showroom.js journey.js minimap.js motor-audio.js parked-cars.js parked-contact.js parking-layout.js
        parking-surfaces.js parking-task.js passat.js perf.js polustrovo.js
        race-lights.js races.js rain.js road-effects.js route-book.js sports-courts.js
        standings.js street-detail.js surface-layout.js tree-fade.js triumph-model.js
        triumph.js vehicle-hulls.js vehicles.js world.js''',
    'dist/city': 'core.js flow.js itinerary.js lanes.js materials.js motorpool.js signals.js stream.js',
    'dist/net': '''
        client.js club.css club.js detail.js fleet.js meet.css meet.js motion.js
        protocol.js render-pose.js replay.js session.js tasks.js time-attack.js titles.js trial.js''',
    'dist/offroad': '''
        controls.js damage.js debris.js drive.js environment.js field.js ground.js grove.js
        landscape.js navigation.js recovery.js ruts.js scout.js sections.js signposts.js
        simulation.js sounding.js tile-data.js trail.css trail.js trophy.js understory.js
        wire.js worker-path.js yard.js''',
    'dist/assets': '''
        BufferGeometryUtils.js GLTFLoader.js OrbitControls.js RGBELoader.js RoundedBoxGeometry.js
        THREE-LICENSE.txt benois-layout.js benois-layout.json feodosiyskaya.js
        meshopt_decoder.module.js meshoptimizer.LICENSE.txt neighbourhood.js north.js
        polygon-clipping.LICENSE.txt polygon-clipping.js polustrovo.js shapki.js
        three.LICENSE.txt three.module.js models/ATTRIBUTION.txt
        rain/Barlow-OFL.txt rain/Barlow.ttf rain/Manrope-OFL.txt rain/Manrope.ttf''',
    'dist/assets/codecs': '''
        Apache-2.0.txt NOTICE.txt basis_transcoder.js ktx-parse.LICENSE.txt zstddec.LICENSE.txt
        libs/ktx-parse.module.js libs/zstddec.module.js loaders/KTX2Loader.js
        math/ColorSpaces.js utils/WorkerPool.js''',
    'server': '''
        campus.mjs campus-plan.mjs career.ts club.ts contacts.ts daily.ts expedition.ts
        groups.ts main.ts origin.ts owner.ts room-link.ts room.ts scores.ts trials.ts
        package.json package-lock.json tsconfig.json''',
    'server/node_modules/ws': 'LICENSE index.js browser.js wrapper.mjs package.json',
    'server/node_modules/ws/lib': '''
        buffer-util.js constants.js event-target.js extension.js limiter.js permessage-deflate.js
        receiver.js sender.js stream.js subprotocol.js validation.js websocket-server.js websocket.js'''
}

def digest(p):
    return sha256(p.read_bytes()).hexdigest()

def assets():
    for rig in RIGS:
        yield 'models/' + rig + '.glb'
        yield 'rain/' + rig + '.glb'
        for i in [1,3]:
            yield f'lod/{rig}-l{i}.glb'
    for name in ('acer.glb asphalt_02_diff_1k.jpg asphalt_02_nor_gl_1k.jpg asphalt_02_rough_1k.jpg '
                 'industrial_sunset_02_puresky_2k.hdr modern_evening_street_1k.hdr').split():
        yield 'rain/' + name
    for name in ('pine_bark_Diffuse forest_ground_04_Diffuse brown_mud_02_Diffuse '
                 'brown_mud_02_nor_gl gravelly_sand_Diffuse gravelly_sand_nor_gl').split():
        yield 'forest/' + name + '.jpg'
    for name in ['paint-normal', 'pajero-h58a-orm', 'jimny-jb74-orm',
                 'optic-normal', 'sidewall-normal', 'tyre-roughness']:
        for ext in ['png','ktx2']:
            yield f'surface/{name}.{ext}'
    yield 'surface/outcrop.jpg'
    yield 'surface/outcrop-n.jpg'
    yield 'surface/brown-mud.ktx2'
    yield 'codecs/basis_transcoder.wasm'
    for key in ROUTES:
        yield f'routes/{key}.jpg'
    for i in range(8):
        yield f'thumb/{i}.webp'
    buf = (ROOT / 'dist/assets/neighbourhood.js').read_text()
    blocks = json.JSONDecoder().raw_decode(buf.split('export const blocks=',1)[1])[0]
    for c in [dict(id='ground',bytes=blocks['bytes']),*blocks['cells']]:
        if not re.fullmatch(r'ground|r-?\d+_-?\d+',c['id']):
            raise ValueError('Bad district identifier')
        name = 'district/' + c['id'] + '.bin'
        if (ROOT / 'dist/assets' / name).stat().st_size != c['bytes']:
            raise ValueError('Inconsistent district manifest ' + name)
        yield name

def sources():
    lock = json.loads((ROOT / 'server/package-lock.json').read_text())
    actual = json.loads((ROOT / 'server/node_modules/ws/package.json').read_text())
    if actual['version'] != lock['packages']['node_modules/ws']['version']:
        raise ValueError('Install the locked ws version with npm ci --prefix server')
    for folder,names in FILES.items():
        for name in names.split():
            yield ROOT / folder / name
    worker = (ROOT / 'dist/offroad/worker-path.js').read_text()
    name = re.fullmatch(r"export const workerPath=new URL\('\./workers/(terrain-[\w-]+\.js)',import.meta.url\);", worker.strip())
    if not name:
        raise ValueError('Rebuild terrain worker')
    yield ROOT / 'dist/offroad/workers' / name[1]
    buf = (ROOT / 'dist/asset-path.js').read_text()
    versions = json.JSONDecoder().raw_decode(buf.split('Object.freeze(',1)[1])[0]
    required = list(assets())
    if set(versions) != set(required):
        raise ValueError('Unexpected or stale assets '+str(set(versions)^set(required)))
    for name in required:
        p = ROOT / 'dist/assets' / name
        if p.resolve() != p or digest(p)[:20] != versions[name]:
            raise ValueError('Stale asset version ' + name)
        yield p

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate inputs without writing the ZIP')
    args = parser.parse_args()
    entries = sorted(sources())
    if len(set(entries)) != len(entries):
        raise ValueError('Duplicate entry')
    names = {}
    for p in entries:
        if not p.is_file() or p.resolve() != p or p.name.startswith('.'):
            raise ValueError(f'Unexpected file {p.relative_to(ROOT)}')
        names[PREFIX + '/' + p.relative_to(ROOT).as_posix()] = digest(p)
    if args.check:
        print(f'Game inputs OK · {len(entries)} files')
        return
    OUT.mkdir(exist_ok=True, parents=True)
    dest = OUT / (PREFIX + '.zip')
    temp = dest.with_suffix('.partial')
    with ZipFile(temp, 'w', compression=ZIP_DEFLATED, compresslevel=6) as out:
        for name,p in zip(names,entries):
            item=ZipInfo(name, date_time=(2026,12,27,0,0,0))
            item.external_attr=0o100644 << 16
            out.writestr(item,p.read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=6)
    with ZipFile(temp) as archive:
        if archive.testzip() or archive.namelist()!=list(names):
            raise ValueError('CRC or member list')
        for path,sha in names.items():
            if sha256(archive.read(path)).hexdigest()!=sha:
                raise ValueError('Digest mismatch '+path)
    temp.replace(dest)
    sha=digest(dest)
    (OUT / 'package.json.checksums').write_text(json.dumps(dict(file=dest.name,sha256=sha,bytes=dest.stat().st_size,files=names),indent=2)+'\n')
    print(f'{dest} · {len(entries)} files · {dest.stat().st_size/1048576:.2f} MiB · {sha}')

if __name__ == '__main__':
    main()
