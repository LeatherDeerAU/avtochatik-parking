from pathlib import Path
from collections import Counter
import json, math

BASE = Path(__file__).resolve().parent
source = json.loads((BASE / 'osm.json').read_text())
index = {(e['type'], e['id']): e for e in source['elements']}
BBOX = [30.400, 59.958, 30.408, 59.9635]


def category(tags):
    if tags.get('building') and tags['building'] != 'no': return 'building'
    if tags.get('amenity') == 'parking': return 'parking'
    if tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank': return 'water'
    if tags.get('leisure') in ('park', 'garden'): return 'park'
    if tags.get('leisure') == 'pitch': return 'pitch'
    if tags.get('highway') in ('footway', 'path', 'cycleway', 'pedestrian', 'steps') and tags.get('indoor') != 'yes': return 'path'
    if tags.get('highway') in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track'):
        return 'road'
    if 'landuse' in tags or tags.get('natural') in ('wood', 'scrub', 'grassland'): return 'landuse'
    if tags.get('barrier'): return 'barrier'
    if tags.get('entrance'): return 'entrance'
    if tags.get('natural') == 'tree': return 'tree'
    if tags.get('highway') == 'street_lamp': return 'street_lamp'
    return None


def signed_area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:])) / 2


def winding(ring, ccw=True):
    return ring if (signed_area(ring) > 0) == ccw else list(reversed(ring))


def stitch(segments):
    pending = [list(s) for s in segments if len(s) >= 2]
    rings = []
    while pending:
        chain = pending.pop(0)
        while chain[0] != chain[-1]:
            match = None
            for i, s in enumerate(pending):
                if chain[-1] == s[0]: match = i, s[1:]; break
                if chain[-1] == s[-1]: match = i, list(reversed(s[:-1])); break
            if match is None: raise ValueError('unclosed member chain')
            i, tail = match
            pending.pop(i)
            chain.extend(tail)
        if len(chain) < 4: raise ValueError('degenerate ring')
        rings.append([[index[('node', n)]['lon'], index[('node', n)]['lat']] for n in chain])
    return rings


def inside(point, ring):
    x, y = point
    result = False
    for a, b in zip(ring, ring[1:]):
        if (a[1] > y) != (b[1] > y):
            crossing = (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]
            if x < crossing: result = not result
    return result


def relation_geometry(element):
    groups = {'outer': [], 'inner': []}
    used = []
    for member in element['members']:
        if member['type'] != 'way': continue
        role = member.get('role') or 'outer'
        if role not in groups: continue
        way = index.get(('way', member['ref']))
        if not way: raise ValueError('missing member way ' + str(member['ref']))
        groups[role].append(way['nodes'])
        used.append(member['ref'])
    outers = stitch(groups['outer'])
    if not outers: raise ValueError('no outer rings')
    polygons = [[winding(ring, True)] for ring in outers]
    for inner in stitch(groups['inner']):
        candidates = [i for i, outer in enumerate(outers) if inside(inner[0], outer)]
        if not candidates: raise ValueError('inner ring without outer')
        # Choose the smallest enclosing outer if nested outer rings exist.
        selected = min(candidates, key=lambda i: abs(signed_area(outers[i])))
        polygons[selected].append(winding(inner, False))
    if len(polygons) == 1: return {'type': 'Polygon', 'coordinates': polygons[0]}, used
    return {'type': 'MultiPolygon', 'coordinates': polygons}, used


def points(geometry):
    def flatten(v):
        if v and isinstance(v[0], (int, float)): yield v
        else:
            for item in v: yield from flatten(item)
    return list(flatten(geometry['coordinates']))


def overlaps(geometry):
    coords = points(geometry)
    if not coords: return False
    return not (max(p[0] for p in coords) < BBOX[0] or min(p[0] for p in coords) > BBOX[2] or max(p[1] for p in coords) < BBOX[1] or min(p[1] for p in coords) > BBOX[3])


def clip_segment(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    lo, hi = 0., 1.
    for p, q in [(-dx, a[0]-BBOX[0]), (dx, BBOX[2]-a[0]), (-dy, a[1]-BBOX[1]), (dy, BBOX[3]-a[1])]:
        if p == 0:
            if q < 0: return None
        elif p < 0: lo = max(lo, q / p)
        else: hi = min(hi, q / p)
        if lo > hi: return None
    return [[round(a[0]+lo*dx, 9), round(a[1]+lo*dy, 9)], [round(a[0]+hi*dx, 9), round(a[1]+hi*dy, 9)]]


def clipped_lines(coords):
    parts = []
    for a, b in zip(coords, coords[1:]):
        segment = clip_segment(a, b)
        if not segment or segment[0] == segment[1]: continue
        if parts and parts[-1][-1] == segment[0]: parts[-1].append(segment[1])
        else: parts.append(segment)
    if not parts: return None
    if len(parts) == 1: return {'type': 'LineString', 'coordinates': parts[0]}
    return {'type': 'MultiLineString', 'coordinates': parts}


def feature(element, kind, geometry, members=None):
    tags = element.get('tags', {})
    try: levels = float(tags['building:levels'])
    except (KeyError, ValueError): levels = None
    if levels is not None and levels.is_integer(): levels = int(levels)
    name = tags.get('name')
    if not name and tags.get('addr:street'): name = tags['addr:street'] + (', ' + tags['addr:housenumber'] if tags.get('addr:housenumber') else '')
    result = {'type': 'Feature', 'id': f"{element['type']}/{element['id']}", 'properties': {'osmId': element['id'], 'osmType': element['type'], 'kind': kind, 'name': name, 'levels': levels, 'tags': tags, 'osmUrl': f"https://www.openstreetmap.org/{element['type']}/{element['id']}"}, 'geometry': geometry}
    if members: result['properties']['memberWayIds'] = members
    return result


features = []
used_members = set()
skipped = []
for element in source['elements']:
    tags = element.get('tags', {})
    kind = category(tags)
    if element['type'] != 'relation' or not kind or tags.get('type') != 'multipolygon': continue
    try: geometry, members = relation_geometry(element)
    except (ValueError, KeyError) as error:
        skipped.append({'osmId': element['id'], 'name': tags.get('name'), 'kind': kind, 'reason': str(error)})
        continue
    if overlaps(geometry):
        features.append(feature(element, kind, geometry, members))
        used_members.update(members)

for element in source['elements']:
    kind = category(element.get('tags', {}))
    if not kind or element['type'] == 'relation': continue
    if element['type'] == 'way' and element['id'] in used_members: continue
    if element['type'] == 'node':
        geometry = {'type': 'Point', 'coordinates': [element['lon'], element['lat']]}
        if overlaps(geometry): features.append(feature(element, kind, geometry))
        continue
    coords = [[p['lon'], p['lat']] for p in element.get('geometry', [])]
    if len(coords) < 2: continue
    if kind in ('building', 'parking', 'water', 'park', 'pitch', 'landuse'):
        if coords[0] != coords[-1] or len(coords) < 4: continue
        geometry = {'type': 'Polygon', 'coordinates': [winding(coords, True)]}
        if not overlaps(geometry): continue
    else:
        geometry = clipped_lines(coords)
        if not geometry: continue
    features.append(feature(element, kind, geometry))


def centroid_polygon(ring):
    # Shift coordinates before computing moments to avoid cancellation at lon=30, lat=60.
    origin = ring[0]
    shifted = [[p[0]-origin[0], p[1]-origin[1]] for p in ring]
    a = sum(p[0]*q[1] - q[0]*p[1] for p,q in zip(shifted, shifted[1:]))
    if abs(a) < 1e-16: return origin, 0.
    cx = sum((p[0]+q[0])*(p[0]*q[1]-q[0]*p[1]) for p,q in zip(shifted, shifted[1:])) / (3*a)
    cy = sum((p[1]+q[1])*(p[0]*q[1]-q[0]*p[1]) for p,q in zip(shifted, shifted[1:])) / (3*a)
    return [cx+origin[0], cy+origin[1]], abs(a/2)

by_id = {f['id']: f for f in features}
anchor, _ = centroid_polygon(by_id['way/118729774']['geometry']['coordinates'][0])
benois_centroids = [centroid_polygon(by_id[f'relation/{rid}']['geometry']['coordinates'][0]) for rid in [7360389, 7360393]]
area_sum = sum(a for _,a in benois_centroids)
benois_center = [sum(c[i]*a for c,a in benois_centroids)/area_sum for i in (0,1)]
meters_lat = 111132.954 - 559.822 * math.cos(2 * math.radians(anchor[1])) + 1.175 * math.cos(4 * math.radians(anchor[1]))
meters_lon = 111412.84 * math.cos(math.radians(anchor[1])) - 93.5 * math.cos(3 * math.radians(anchor[1]))
east = (benois_center[0] - anchor[0]) * meters_lon
north = (benois_center[1] - anchor[1]) * meters_lat
angle = math.atan2(east, -north)
c, s = math.cos(angle), math.sin(angle)

layout = {
    'type': 'FeatureCollection',
    'metadata': {
        'crs': 'EPSG:4326', 'coordinateOrder': '[longitude, latitude]',
        'source': source['source'], 'additionalSources': source.get('additional_sources', []), 'fetchedAt': source['fetched_at'],
        'license': 'ODbL 1.0', 'licenseUrl': 'https://opendatacommons.org/licenses/odbl/1-0/',
        'attribution': '© OpenStreetMap contributors', 'attributionUrl': 'https://www.openstreetmap.org/copyright',
        'requestedBbox': BBOX,
        'geometryPolicy': 'Complete intersecting area polygons are preserved, including portions outside the bbox. Lines are clipped to the bbox. Incomplete relations are omitted, not guessed. Parent multipolygon member ways are not duplicated as features. Building parts without a building tag are excluded in favor of whole footprints. Heights are not inferred.',
        'anchor': {'lon': anchor[0], 'lat': anchor[1], 'sourceFeature': 'way/118729774', 'description': 'Centroid of the mapped rear parking area west of Benois'},
        'recommendedTransform': {
            'eastMetersPerLongitudeDegree': meters_lon, 'northMetersPerLatitudeDegree': meters_lat,
            'worldXFromEastNorth': [c, s], 'worldZFromEastNorth': [-s, c],
            'formula': 'E=(lon-anchor.lon)*eastMetersPerLongitudeDegree; N=(lat-anchor.lat)*northMetersPerLatitudeDegree; x=cos(theta)*E+sin(theta)*N; z=-sin(theta)*E+cos(theta)*N',
            'thetaDegrees': math.degrees(angle),
            'threeJsYawDegreesIfBaseIsEastXNorthPositiveZ': math.degrees(angle),
            'purpose': 'Benois lies on negative world Z; the park and inner campus lie on positive world Z.'
        },
        'countsByKind': dict(Counter(f['properties']['kind'] for f in features)),
        'skippedRelations': skipped
    },
    'features': features
}

for rid in (7360389, 7360393):
    assert f'relation/{rid}' in by_id
for f in features:
    g = f['geometry']
    assert all(len(p) == 2 and all(math.isfinite(x) for x in p) for p in points(g))
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
    for poly in polys:
        for ring in poly:
            assert len(ring) >= 4 and ring[0] == ring[-1]
    if f['properties']['osmType'] == 'way': assert f['properties']['osmId'] not in used_members
assert len({f['id'] for f in features}) == len(features)

(BASE / 'layout.json').write_text(json.dumps(layout, ensure_ascii=False, separators=(',', ':')) + '\n')
print(json.dumps({'file': str(BASE / 'layout.json'), 'bytes': (BASE / 'layout.json').stat().st_size, 'features': len(features), 'countsByKind': layout['metadata']['countsByKind'], 'anchor': layout['metadata']['anchor'], 'recommendedTransform': layout['metadata']['recommendedTransform'], 'skippedRelations': skipped}, ensure_ascii=False, indent=2))
