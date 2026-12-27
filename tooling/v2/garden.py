"""Reproject a bounded part of the project's local OSM extract. Never fetch maps."""
from benois_source import *
from collections import Counter
import hashlib

out=root/'outputs/city'
out.mkdir(parents=True,exist_ok=True)
def write(path,value):
    path.write_text(json.dumps(value,separators=(',',':'),ensure_ascii=False)+'\n')

# Direction follows each way. Never repair a disconnected graph using a straight line.
garden=[31370013,70418447,605291336,362911259,362911255,362911257,362902849,516787407,764505979]
metal=[31370013,1118944223,1118920573,1118920565,1119076354,1119076348,1119076352,35334962,62000810,62000800,172322382,759522526,270550263,516999320,516999322]
opposite=[70418442,362911241,1118920563,362911262,770617427,362911261,1136740130,62000801,362911254,362911242,
    31398066,745940259,348102883,62000805,1118920569,1119076355,1119076349,1118920564,1118920574,1118944222,172321081,62000799,1119076350]
replace=[172323235,362911256,362911257,413169569]
local=[362911239,37740605,45173103,31386714,1127361343,1127361344,450106510,1127361345,362911243]
def path(ids):
    pts=[]
    for i in ids:
        p=line(i)
        if pts:
            assert p[0]==pts[-1],(i,pts[-1],p[0])
            p=p[1:]
        pts+=p
    return pts

def center(xy):return [sum(a)/len(a) for a in zip(*xy)]
def area(p):return abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]))/2)
def region(x,z):return -272<x<535 and 115<z<596 or 510<x<1110 and -290<z<456
def inside(x,z):return -305<x<1130 and -321<z<625
def value(tags,key,fallback):
    try:return float(tags.get(key,''))
    except ValueError:return fallback
def road(i):
    t=ways[i]['tags']; lanes=int(t.get('lanes',2))
    sub=t.get('highway') in ('service','residential')
    width=round(value(t,'width',5.6 if t.get('highway')=='service' else max(4.3,lanes*3.45+.35)),2)
    if i==118749846:width=6.6
    return dict(id=i,line=line(i),width=width,lanes=1 if sub else lanes,name=t.get('name',''),oneway=t.get('oneway')=='yes')
arteries=sorted((set(garden+metal+opposite+local)-used)|set(replace))
roads=list(map(road,arteries))
building=[];walk=[];parks=[];parking=[]
for i,w in sorted(ways.items()):
    t=w.get('tags',{})
    if not t or (i in used and i!=374105919) or i in arteries:continue
    xy=line(i)
    if not region(*center(xy)) or not all(inside(*p) for p in xy):continue
    closed=xy[0]==xy[-1] and len(xy)>3
    if t.get('building') and t['building'] not in ('roof','no') and closed and area(xy)>26:
        keep=['building','building:material','building:levels','building:levelPlan','design:ref','height','addr:housenumber','addr:street']
        levels=round(value(t,'building:levels',1 if area(xy)<240 else 4))
        props=dict(osmId=i,name=t.get('name',''),levels=levels,tags={k:t[k] for k in keep if k in t})
        building.append(dict(properties=props,geometry=dict(type='Polygon',coordinates=[xy])))
    elif t.get('highway')=='service' and t.get('access','yes') not in ('private','no','customers') and t.get('motor_vehicle')!='no' and not t.get('tunnel') and length(xy)>4:
        roads.append(road(i))
    elif t.get('highway') in ('footway','path','pedestrian') and not t.get('area')=='yes' and not t.get('tunnel') and length(xy)>3:
        crossing=t.get('footway')=='crossing'
        walk.append(dict(id=i,line=xy,width=value(t,'width',4 if crossing else 2.25),crossing=crossing,walk=True))
    elif closed and (t.get('leisure') in ('park','garden') or t.get('landuse')=='grass'):
        parks.append(dict(id=i,ring=xy))
    elif closed and t.get('amenity')=='parking' and t.get('access') not in ('no','private'):
        parking.append(dict(id=i,ring=xy))

node_tags={e['id']:e['tags'] for e in elements if e['type']=='node' and 'tags' in e}
stops=[9931391550,3072852905,649585028,9931391548,729461288,3069680182,8145283153,2583684885,3066464449,4916960399,12393590464]
stops=[dict(id=i,point=nodes[i],name=node_tags[i]['name']) for i in stops]
signals=[]
for i in arteries:
    for n in ways[i]['nodes']:
        t=node_tags.get(n,{})
        if t.get('highway') in ('traffic_signals','crossing'):
            signals.append(dict(road=i,id=n,point=nodes[n],light=t.get('highway')=='traffic_signals' or t.get('crossing')=='traffic_signals'))
# Modelled bays in the mapped parking aisle by Orlovsky. Keep the middle of
# 118749846 clear for a turn towards the public exit at 362911247.
a,b=line(118749846)[1:3]
dx,dz=[(q-p)/math.dist(a,b) for p,q in zip(a,b)]
def at(d,u):return [round(a[0]+d*dx+u*dz,3),round(a[1]+d*dz-u*dx,3)]
apron=[at(6,-3.3),at(68,-3.3),at(68,8.7),at(6,8.7),at(6,-3.3)]
bays=[dict(x=x,z=z,yaw=round(math.atan2(-dz,dx),7)) for x,z in [at(8.7+3*i,5.9) for i in range(20)]]
for k,ids in [('garden',garden),('metal',metal)]:
    route=path(ids)
    assert route[0]==route[-1]
    print(k,len(route),round(length(route),2),'m')
graph={str(i):line(i) for i in sorted(set(garden+metal+[362911256,839400926,172323234,242614490,33551634,118523899]))}
write(out/'map.json',dict(roads=roads,replace=replace,parks=parks,walk=walk,parking=parking,building=building,stops=stops,signals=signals,
    apron=apron,bays=bays,markers=[[at(7.2+i*3,3.2),at(7.2+i*3,8.6)] for i in range(21)],bounds=dict(minX=-411,maxX=1120,minZ=-724,maxZ=613)))
write(out/'paths.json',dict(edges=graph,garden=garden,metal=metal))
source=dict(credit='© OpenStreetMap contributors · Open Database License 1.0',source='https://www.openstreetmap.org/copyright',
    local='benois-osm.json',originalSha256=osm.get('source_sha256'),sha256=hashlib.sha256(src.read_bytes()).hexdigest(),roads=len(roads),arteries=arteries,service=len(roads)-len(arteries),replacements=replace,
    footprints=len(building),walk=len(walk),crossings=sum(w['crossing'] for w in walk),parks=len(parks),signals=len(signals),
    shelters=len(stops),loopsMetres=[round(length(path(ids)),2) for ids in (garden,metal)],
    measured={'stop':nodes[2493156548],'canopy':line(1067792743),'sports':[w['id'] for w in ways.values() if w.get('tags',{}).get('leisure')=='pitch' and w['id'] in used]})
write(out/'survey.json',source)
(root/'data').mkdir(exist_ok=True)
write(root/'data/survey.json',source)
print(source)
print('bays',bays[0],bays[-1])

