"""Small offline inventory of the licensed project map, coordinates in metres."""
from pathlib import Path
import math,json
root=Path(__file__).resolve().parents[2]
src=root/'tooling/fixtures/jimny-forest/benois-osm.json'
osm=json.loads(src.read_text())
elements=osm['elements']
ways={e['id']:e for e in elements if e['type']=='way'}
def project(p):
    east=(p['lon']-30.40495)*111320*math.cos(math.radians(59.95935))
    north=(p['lat']-59.95935)*111320
    c=math.cos(math.pi/6)
    return [round(.5*east+c*north,2),round(c*east-.5*north,2)]
nodes={p['id']:project(p) for p in elements if p['type']=='node'}
def line(i):return [nodes[n] for n in ways[i]['nodes']]
def ends(i):
 xy=line(i)
 return [tuple(map(round,a)) for a in [xy[0],xy[-1]]]
def length(p):return sum(math.dist(a,b) for a,b in zip(p,p[1:]))
def js(file,name):
 s=(root/'dist/assets'/file).read_text().split('export const '+name)[1].split('=',1)[1]
 return json.JSONDecoder().raw_decode(s.strip())[0]
legacy=js('benois-layout.js','campusLayout')['features']
ext=js('feodosiyskaya.js','extension')
river=js('polustrovo.js','streets')
used={int(f['properties']['osmId']) for f in legacy}|{int(f['properties']['osmId']) for f in ext['buildings']+js('polustrovo.js','factories')}|{r['id'] for r in ext['roads']+river}
if __name__=='__main__':
 print(osm.get('bounds'),osm.get('osm3s'),len(used))
 named=[]
 for i,w in ways.items():
  t=w.get('tags',{})
  h=t.get('highway')
  if not h or h in ('path','cycleway','footway','steps','service','corridor','pedestrian','construction','proposed','platform','track'):continue
  name=t.get('name','')
  named.append((name,h,i,t.get('lanes',''),t.get('oneway',''),round(length(line(i))),ends(i)))
 for name,h,i,l,d,k,s in sorted(named):print('+' if i in used else '-',i,name or h,l,d,k,s)
 for e in elements:
  if e['type']=='node' and e.get('tags',{}).get('highway')=='bus_stop':print(e['id'],e['tags'].get('name'),nodes[e['id']])
