"""Blender 5.3. Reproducible, vertex-coloured urban tree, units in metres."""
import bpy, math, random, sys
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
rng=random.Random(3107)
U=rng.uniform
# Identical seeded skeleton to the first Blender maple. Geometry and
# clustered foliage share these exact branch ends in both draw calls.
import json
branches=[];tufts=[]
def world(p):return [round(n,5) for n in (p.x,p.z,-p.y)]

def branch(a,b,r):
    branches.append([world(a),world(b),r])

def tuft(p):
    leaves=[]
    tufts.append([world(p),leaves])
    for i in range(29):
        d=Vector([U(-1,1) for _ in range(3)]).normalized()
        a=p+d*U(.04,.77)
        x=d.orthogonal().normalized()*U(.13,.33)
        y=d.cross(x)*1.48
        glow=U(.48,1.05)*(.45+.56*(a.z/9)+.18*d.z)
        c=(glow*.84,glow*U(.68,.95),glow*.43)
        leaves.append([world(a),world(d),world(x),world(y),[round(k,4) for k in c]])

trunk=Vector((0,0,0))
for i in range(8):
    nxt=trunk+Vector((U(-.14,.14),U(-.13,.14),1.01))
    branch(trunk,nxt,.21-i*.022); trunk=nxt
    if i<1: continue
    for j in range(4):
        angle=i*2.39+j*1.571
        ray=Vector((math.cos(angle),math.sin(angle),0))
        up=Vector((0,0,1))
        m=trunk+ray*U(.42,1.23)+up*U(.32,.85)
        branch(trunk,m,.081-i*.005)
        for l in range(4):
            q=m+ray*U(.42,1.6)*(1-i*.09)+ray.cross(up)*U(-1.22,1.22)+up*U(.15,1.68)
            branch(m,q,.038)
            tuft(q)

out=Path(__file__).resolve().parents[2]/'outputs/city'
out.mkdir(parents=True,exist_ok=True)
(out/'maple.json').write_text(json.dumps(dict(branches=branches,tufts=tufts),separators=(',',':')))
print(len(branches),'branches,',len(tufts),'clusters')
