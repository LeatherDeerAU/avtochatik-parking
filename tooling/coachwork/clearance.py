"""Sample the steering and bump envelope against actual fenders and liners."""
import bpy
import json
from math import atan2, cos, sin
import sys
from pathlib import Path
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

name=sys.argv[1]
assert name in ('jimny-jb74','pajero-h58a')
mini=name=='pajero-h58a'
bpy.ops.wm.open_mainfile(filepath=str(Path('outputs/coachwork',name+'.blend').resolve()),load_ui=False,use_scripts=False)
meshes=list(bpy.context.view_layer.objects)
def triangles(obj):
    mesh=obj.data
    mesh.calc_loop_triangles()
    return [(tuple(t.vertices),mesh.materials[t.material_index].name) for t in mesh.loop_triangles]

points=[];faces=[];labels=[]
for o in meshes:
    if o.get('wheel') or o.get('caliperFor') or o.get('suspension'):continue
    index=len(points)
    points.extend(o.matrix_world@v.co for v in o.data.vertices)
    for ids,mat in triangles(o):
        # Include every stationary body part in the vertical wheel envelope.
        if min(points[index+i].z for i in ids)>.99:continue
        faces.append(tuple(index+i for i in ids))
        labels.append(o.name+'/'+mat)
body=BVHTree.FromPolygons(points,faces,all_triangles=True)
checks=0
hits={}
tyres={}
for o in meshes:
    if not o.get('wheel'):continue
    verts=[v.co.copy() for v in o.data.vertices]
    tread=[ids for ids,m in triangles(o) if m=='Tyre']
    tyres[o['corner']]=(verts,tread)
    limit=.551 if mini else .60
    angles=[-limit,-.47,-.25,0,.25,.47,limit] if o['front'] else [0]
    if mini and o['front']:
        # dist/handling.js wheelAngle. The steering input bounds the
        # centre angle, but the inside tyre reaches a tighter lock.
        for theta in (-limit,limit):
            angles.append(atan2(2.28*sin(theta),2.28*cos(theta)-o.location.x*sin(theta)))
    for theta in angles:
        for spring in (0,.093 if mini else .11,-.128 if mini else -.155):
            for roll in (0,.261):
                tx=Matrix.Translation(o.location+Vector((0,0,spring))) @ Matrix.Rotation(theta,4,'Z') @ Matrix.Rotation(roll,4,'X')
                wheel=BVHTree.FromPolygons([tx@v for v in verts],tread,all_triangles=True)
                checks+=1
                for a,b in body.overlap(wheel):
                    lab=labels[a]
                    hits.setdefault(lab,(o.name,theta,spring,tuple(round(k,4) for k in points[faces[a][0]])))
print(name,'clearance',checks,'poses',hits,flush=True)
assert checks==(120 if mini else 96) and not hits

# Optionally replay the camera capture. Convert each recorded steering,
# camber and spin angle to Blender, then test in the moving shell's frame.
if len(sys.argv)>2:
    rows=json.loads(Path(sys.argv[2]).read_text(encoding='utf-8'))
    assert len(tyres)==4 and rows
    def pos(x,y,z):
        return Matrix.Translation(Vector((x,-z,y)))
    def rx(t):
        return Matrix.Rotation(t,4,'X')
    def ry(t):
        return Matrix.Rotation(t,4,'Z')
    def rz(t):
        return Matrix.Rotation(-t,4,'Y')
    count=0
    for i,row in enumerate(rows):
        assert i==row['f'] and {w['name'] for w in row['wheels']}==tyres.keys()
        shell=pos(*row['body']) @ rx(row['pitch']) @ rz(row['roll'])
        view=shell.inverted()
        for w in row['wheels']:
            verts,tread=tyres[w['name']]
            tx=view @ pos(w['x'],w['y'],w['z']) @ ry(w['steer']) @ rz(w['angle']) @ rx(w['spin'])
            wheel=BVHTree.FromPolygons([tx@v for v in verts],tread,all_triangles=True)
            count+=1
            for a,b in body.overlap(wheel):
                hits.setdefault(labels[a],(i,w['name']))
    print(name,'frames',len(rows),'wheel poses',count,'contacts',hits,flush=True)
    assert count==4*len(rows) and not hits
