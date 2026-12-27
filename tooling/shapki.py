"""Build the local map from an OSM Map API export (ODbL).
curl 'https://api.openstreetmap.org/api/0.6/map.json?bbox=31.174,59.577,31.206,59.596' -o outputs/jimny-forest/shapki-osm.json
Run from the root of the game. game=1 indicates adapted paths and connectors.
"""
import math,collections,json
from pathlib import Path
src=Path('outputs/jimny-forest')
elements=json.loads((src/'shapki-osm.json').read_text())['elements']
ways={e['id']:e for e in elements if e['type']=='way'}
nodes={e['id']:e for e in elements if e['type']=='node'}
def xy(i):
 p=nodes[i];return (round((p['lon']-31.18)*56490),round((59.595-p['lat'])*111400))
def vs(w):return [xy(i) for i in w['nodes'] if i in nodes]
def bounds(pts):
 if not pts:return []
 return (min(x for x,y in pts),min(y for x,y in pts),max(x for x,y in pts),max(y for x,y in pts))
def length(p):return round(sum(math.dist(i,j) for i,j in zip(p,p[1:])))

def path(k):return vs(ways[k])
def join(*seq):
 p=[]
 for a in seq:
  if p:
   assert p[-1]==a[0] or math.dist(p[-1],a[0])<27,(p[-1],a[0])
   p+=a[1:] if p[-1]==a[0] else a
  else:p+=a
 return p
def seg(p,f=False):
 return {'game':int(f),'p':p}
common=join(path(599475603)[::-1],path(862191497)[::-1],path(831274097),path(831274095)[:6][::-1])
east=path(831274090)
finish=path(211171873)[:2]
last=join(east[:13][::-1],path(211171874)[::-1],finish)
trail=join([common[-1]],path(848864752),path(93383107)[:4])
routes=[
 [seg(join(common,east[:34][::-1],path(211171874)[::-1],finish))],
 [seg(common),seg(join(trail,path(93383152)[::-1]),True),seg(join(path(831274093)[::-1],path(831274091)[::-1],last))],
 [seg(common),seg(join(trail,path(93383107)[3:],path(862168043)),True),seg(join(path(203997916)[2:][::-1],path(893932898)[::-1])),seg(path(848209394)[35:],True),seg(join(path(893932899),path(893142789)[:5][::-1],path(92503331),finish))]
]
for r in routes:
 print('route m',length(join(*[s['p'] for s in r])), 'incl game m',sum(length(s['p']) for s in r if s['game']), 'gaps', [math.dist(a['p'][-1],b['p'][0]) for a,b in zip(r,r[1:])])
 assert all(a['p'][-1]==b['p'][0] for a,b in zip(r,r[1:]))
print('to fork',length(common),'spit',length(path(862191497)))
print('start',common[0],'fork',common[-1],'end',last[-1])
water4=join(path(1529877588),path(1529877587),path(187372781),path(23754395))
def include(w):
 p=vs(w)
 if not p:return False
 a,b,c,d=bounds(p)
 return a<=1620 and b<=1960 and c>=-340 and d>=-100
def feature(tag,classes):
 return [vs(w) for w in ways.values() if w.get('tags',{}).get(tag) in classes and include(w)]
data={'lake':[water4,path(23754400),path(178093049),path(93523152),path(670416636)],'beach':feature('natural',('beach','sand')),'road':feature('highway',('tertiary','secondary')),'track':feature('highway',('track','service','unclassified','residential')),'trail':feature('highway',('path','footway')),'island':[path(105921136)],'routes':routes,'km':[('{:.2f}'.format(length(join(*[s['p'] for s in r]))/1000)).replace('.',',') for r in routes]}

Path("dist/assets/shapki.js").write_text(
 "// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright\nexport const shapki="+json.dumps(data,separators=(',',':'))+";\n")
