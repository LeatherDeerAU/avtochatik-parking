"""Extract the connected northern quarry loops from the local Shapki export.
Same metre scale as tooling/shapki.py, origin translated by 420 m on both
axes. Only the segment explicitly tagged game is an invented road.
"""
import json
import math
from pathlib import Path

root = Path(__file__).resolve().parents[2]
src = root / 'tooling/fixtures/jimny-forest/shapki-osm.json'
elements = json.loads(src.read_text())['elements']
ways = {e['id']: e for e in elements if e['type']=='way'}
nodes = {e['id']: e for e in elements if e['type']=='node'}
def local(x,z):
    return [420+x,420+z]
def path(i):
    pts = [nodes[n] for n in ways[i]['nodes']]
    return [local(round((v['lon']-31.18)*56490), round((59.595-v['lat'])*111400)) for v in pts]
def clip(i,start,end):
    pts = path(i)
    a,b = pts.index(local(*start)),pts.index(local(*end))
    return {'way':i, 'game':0, 'p':pts[a:b+1] if b>a else pts[b:a+1][::-1]}
a,b,c,d,e,f,g = (-300,-99),(-165,-97),(-24,113),(-191,142),(503,-283),(-329,-126),(-112,-169)
north_path = [f,(-345,-159),(-295,-199),(-220,-220),(-157,-211),g]
routes = [
 [clip(40416096,a,b),clip(1308548439,b,c),clip(1475248241,c,d),clip(40416094,d,a)],
 [clip(40416096,b,e),clip(1475248241,e,c),clip(1308548439,c,b)],
 [clip(40416094,a,f),{'game':1,'p':[local(*p) for p in north_path]},clip(40416096,g,a)]]
ids = dict(lake=[34958761,40416084,40416085,105045000],road=[40416094,1475248241],
           track=[40416096,1308548439,1105205732,1308548436,1308548437,1308548440],
           island=[],beach=[],trail=[])
data = {k:[path(i) for i in v] for k,v in ids.items()}
for p in data['lake']: assert p[0]==p[-1]
km=[]
for r in routes:
    for s,t in zip(r,r[1:]+r[:1]): assert s['p'][-1]==t['p'][0]
    def distance(s):return sum(math.dist(x,y) for x,y in zip(s['p'],s['p'][1:]))
    metres=sum(map(distance,r))
    print('loop',round(metres,1),'m, game',round(sum(distance(s) for s in r if s['game']),1),'m')
    km.append(f'{metres/1000:.2f}'.replace('.',','))
data.update(ids=ids,routes=routes,km=km)
(root/'dist/assets/north.js').write_text(
    '// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright\n'
    '// Rebuild with tooling/v2/north.py. The dashed path (game=1) is fictional.\n'
    'export const north='+json.dumps(data,separators=(',',':'))+';\n')
