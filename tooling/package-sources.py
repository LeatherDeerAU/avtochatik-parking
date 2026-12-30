"""Create a reproducible developer kit based on the verified runtime allowlist."""
import argparse
import gzip
import io
import json
from hashlib import sha256
from pathlib import Path
import runpy
import tarfile

game = runpy.run_path(str(Path(__file__).with_name('package-game.py')))
ROOT, OUT = game['ROOT'], game['OUT']
EXTRA = {
    '': 'BUILD.md MODELING.md README.md NETWORKING.md OFFROAD.md ROADMAP.md START_V2.md',
    'tooling': '''
        drive-metrics.mjs feodosiyskaya.py package-game.py package-sources.py
        polustrovo.py shapki.py vehicle-hulls.mjs test-batches.mjs test-coach-compare.mjs test-district.mjs
        test-expedition.mjs test-forest-v2.mjs test-handling.mjs test-journey.mjs
        test-motion.mjs test-minimap.mjs test-north.mjs test-races.mjs test-shapki.mjs
        test-traffic.mjs test-trail-audio.mjs test-trail-navigation.mjs
        test-tree-lod.mjs test-trophy.mjs''',
    'tooling/coachwork': '''
        build.sh clearance.py distance.mjs finish_v2.py fleet.py studio.py mini.py pajero_mesh.py sierra.py sierra_dimensions.py sierra_surface.py sierra_views.py sierra_export.py sierra_export.mjs jimny.py pack.mjs pajero.py
        prepare.mjs precision.mjs rebuild-4x4.sh shapes.py showroom.py swift.py''',
    'tooling/network': '''
        bench-expedition.mjs career-smoke.mjs career.test.mjs channel.mjs club.test.mjs
        contacts.test.mjs convoy.test.mjs core.test.mjs daily-smoke.mjs daily.test.mjs delay.mjs
        expedition.test.mjs group-lab.mjs group-smoke.mjs groups.test.mjs lab.mjs
        load.mjs matrix.mjs park.mjs parking-contact.test.mjs pedals.test.mjs
        server.test.mjs session.test.mjs slide.test.mjs smooth.test.mjs
        trail-lab.mjs trial-lab.mjs trial-smoke.mjs trials.test.mjs''',
    'tooling/v2': '''
        accuracy.mjs arrival.mjs assets.mjs bench.mjs benois_source.py body-review.mjs coach-roads.mjs coach-review.mjs jimny-check.mjs ridge-video.mjs boot-cpu.mjs bridge.mjs browser.mjs
        coach-light.mjs coach-compare.mjs
        build-district.mjs build-worker.mjs canopy.mjs horizon.mjs city-facades.mjs city-geometry.mjs
        city-views.mjs club-drive.mjs collection.mjs convoy.mjs codecs.mjs commands.mjs coop.mjs cpu.mjs crash.mjs
        debris-benchmark.mjs drive-city.mjs entry.mjs entry-profile.mjs fleet-shading.mjs fog-lab.mjs
        forest-view.mjs garden.py garage-review.mjs guide-inputs.mjs guide-play.mjs guide-view.mjs
        inputs.json input-city.mjs inspect.mjs kit-check.mjs lane-paths.mjs latency.mjs layers.mjs levels.mjs map-review.mjs
        maple.mjs maple.py maple-review.mjs mission-smoke.mjs north.mjs north.py package-lock.json package.json
        paint.mjs microfinish.mjs pair-bench.mjs pair-covers.mjs paired-touch.mjs portraits.mjs quick.mjs reflection.mjs river-pair.mjs
        crossing-room.mjs ride-check.mjs ride-layout.mjs pathways.mjs reel.mjs replay-clips.mjs returning.mjs extra-goal.mjs route-fit.mjs pocket.mjs review.mjs response-lab.mjs route-covers.mjs route-map.mjs route-map.template.html seat.mjs shell-check.mjs
        soil.mjs stalls.mjs storm.mjs stream-check.mjs street-driver.mjs street-run.mjs
        terrain-worker.ts test-drives.mjs texture-check.mjs thumbs.mjs traffic-lab.mjs travel.mjs wire.mjs
        tree-drive.mjs tsconfig.json verify-kit.py video.mjs visitor-review.mjs weight.mjs weight-check.mjs''',
    'tooling/v2/gpu': 'compare.mjs pajero-baseline.glb scene.mjs server.mjs',
    'dist': '__review.html',
    'dist/assets/models': 'swift.glb passat.opt.glb golf.glb cayman.glb univ.glb',
    'model-sources/passat': 'package.json package-lock.json',
    'tooling/fixtures/gltf-validator': 'LICENSE NOTICES gltf_validator.dart.js index.js package.json',
    'tooling/fixtures/jimny-forest': 'benois-osm.json shapki-osm.json',
    'tooling/fixtures/arrival-0': 'benois-campus.js detail.js parking-layout.js street-detail.js trail.js world.js',
    'tooling/fixtures/baseline-weight': 'drive-snapshot.js',
    'tooling/fixtures/weight-r1': 'drive.js',
    'tooling/fixtures/trees-stall-1': 'landscape.js',
    'tooling/fixtures/visitors-0': 'parked-cars.js',
    'tooling/fixtures/maple-1': 'acer.glb street-detail.js',
    'tooling/fixtures/maple-r2': 'street-detail.js rain.js'
}

def members():
    yield from game['sources']()
    for folder,files in EXTRA.items():
        for name in files.split():
            yield ROOT / folder / name
    # Keep before/after shading experiments reproducible without unpacking
    # or importing the rest of the development and measurement directories.
    for model in game['RIGS']:
        yield ROOT / 'tooling/fixtures/fleet-lod-v1/rain' / (model + '.glb')
        for level in [1,3]:
            yield ROOT / 'tooling/fixtures/fleet-lod-v1/lod' / f'{model}-l{level}.glb'

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate game and source inputs without writing the TGZ')
    args = parser.parse_args()
    paths = sorted(members())
    if len(set(paths)) != len(paths):
        raise ValueError('Duplicate entry')
    for p in paths:
        rel = p.relative_to(ROOT)
        if p.resolve()!=p or not p.is_file() or any(s.startswith('.') for s in rel.parts):
            raise ValueError(f'Not a regular input {rel}')
        if rel.parts[:2]==('server','data') or ('node_modules' in rel.parts and rel.parts[:3]!=('server','node_modules','ws')):
            raise ValueError(f'Not part of kit {rel}')
    if args.check:
        print(f'Developer kit inputs OK · {len(paths)} files')
        return
    OUT.mkdir(exist_ok=True, parents=True)
    names = {}
    out = OUT / 'sources-v2.tgz'
    temp = OUT / 'sources-v2.tgz.partial'
    with temp.open('wb') as stream, gzip.GzipFile(filename='',mode='wb',fileobj=stream,compresslevel=5,mtime=0) as zipped:
        with tarfile.open(fileobj=zipped,mode='w',format=tarfile.PAX_FORMAT) as tar:
            for p in paths:
                rel=p.relative_to(ROOT)
                data=p.read_bytes()
                name='sources-v2/candidate/'+rel.as_posix()
                names[name]=sha256(data).hexdigest()
                entry=tarfile.TarInfo(name)
                entry.mode=0o755 if name.endswith('.sh') else 0o644
                entry.size=len(data)
                tar.addfile(entry,io.BytesIO(data))
    with tarfile.open(temp,'r:gz') as tar:
        seen=[]
        for item in tar:
            assert item.isfile() and item.name in names
            assert sha256(tar.extractfile(item).read()).hexdigest()==names[item.name]
            seen.append(item.name)
        assert list(names)==seen
    temp.replace(out)
    info=dict(file=out.name,bytes=out.stat().st_size,sha256=game['digest'](out),files=names)
    (OUT / 'sources.json.checksums').write_text(json.dumps(info,indent=2)+'\n')
    print(out,len(names),'files',round(info['bytes']/1048576,2),'MiB',info['sha256'])

if __name__=='__main__':
    main()
