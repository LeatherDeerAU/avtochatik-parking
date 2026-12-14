"""Calibrate, re-rig and detail the CC BY JB74 in Blender. Run prepare.mjs first."""
from pathlib import Path
import math,sys,bpy,bmesh
from mathutils import Vector as V,Matrix
from mathutils.bvhtree import BVHTree
from math import sin,cos,pi,tau
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
from shapes import B,T,material,Batch,project,steel,trim,black,led,alloy,glass,rubber,red
output=Path.cwd()/'outputs/coachwork'
bpy.ops.import_scene.gltf(filepath=str(output/'jimny-source.glb'))
obs=[o for o in bpy.context.scene.objects if o.type=='MESH']
p=[o.matrix_world@V(v) for o in obs for v in o.bound_box]
lo=V([min(d) for d in zip(*p)])
hi=V([max(d) for d in zip(*p)])
origin=(lo+hi)/2
origin.z=lo.z
scale=3.55/(hi.y-lo.y)
tyres=['Charcoal_4','Color_007_3']
def corner(p):return int(p.x>0)+2*int(p.y<0)
boxes=[[] for i in range(4)]
for o in obs:
    mat=Matrix.Scale(scale,4)@Matrix.Translation(-origin)@o.matrix_world
    o.parent=None
    o.matrix_world=Matrix.Identity(4)
    o.data.transform(mat)
    if o.active_material.name in tyres:
        for v in o.data.vertices:
            if abs(v.co.x)>.45 and v.co.z<.85:boxes[corner(v.co)].append(v.co.copy())
for o in list(bpy.context.scene.objects):
    if o.type!='MESH':bpy.data.objects.remove(o,do_unlink=True)
centres=[V([.5*(min(d)+max(d)) for d in zip(*box)]) for box in boxes]
radii=[(max(p.z for p in box)-min(p.z for p in box))/2 for box in boxes]
print('Measured wheel positions:',[tuple(T(c)) for c in centres],radii)
front,rear=-centres[2].y,-centres[0].y
shift=(2.25-front+rear)/2
def delta(z):
    knots=[(-1.775,0),(rear-.43,-shift),(rear+.43,-shift),(front-.43,shift),(front+.43,shift),(1.775,0)]
    for (a,v),(b,w) in zip(knots,knots[1:]):
        if z<=b:return v+(w-v)*(z-a)/(b-a)
    return 0
paint=bpy.data.materials['Color_F03']
p=paint.node_tree.nodes.get('Principled BSDF')
p.inputs['Base Color'].default_value=(.565,.526,.365,1)
p.inputs['Metallic'].default_value=.21
p.inputs['Roughness'].default_value=.3
wheelmat=material('JB alloy',(.145,.168,.192),.64,.32)
cladding=material('Sierra bumpers',(.024,.026,.03),.05,.63)
amber=material('Amber lens',(.98,.225,.02),.2,.23,(.76,.11,.001))
rolling=[Batch('Roll_'+corner) for corner in ['RN','RP','FN','FP']]
# Keep the original chunky tread, spare and cast wheels. Pull each rolling
# submesh out of the SketchUp material batches before deforming the body.
for o in obs:
    m=o.data
    source=o.active_material.name
    if source in tyres or source in ['Color_M06','hood_grey','Charcoal_1','Color_M07']:
        m.materials[0]=rubber if source in tyres else trim
    if source=='Color_M07':m.materials[0]=cladding
    if source=='Translucent_Glass_Gold':m.materials[0]=amber
    if source in ['Color_M08','Color_M04']:m.materials.append(paint)
    vertices=[v.co.copy() for v in m.vertices]
    def inwheel(v):
        i=corner(v)
        c=centres[i]
        return i if abs(v.x-c.x)<.128 and (v.y-c.y)**2+(v.z-c.z)**2<(radii[i]+.007)**2 else -1
    corners=[inwheel(v) for v in vertices]
    indices={}
    todel=[]
    for f in m.polygons:
        ids=list(f.vertices)
        n=corners[ids[0]]
        if n>=0 and all(corners[i]==n for i in ids):
            w=rolling[n]
            for i in ids:
                if i not in indices:indices[i]=w.vertex(T(vertices[i]-centres[n]))
            w.face([indices[i] for i in ids],rubber if source in tyres else wheelmat)
            todel.append(f.index)
        elif source in ['Color_M08','Color_M04'] and min(vertices[i].z for i in ids)>1.60:f.material_index=1
    if len(todel)==len(m.polygons):
        bpy.data.objects.remove(o,do_unlink=True)
        continue
    for v in m.vertices:v.co.y-=delta(-v.co.y)
    bm=bmesh.new()
    bm.from_mesh(m)
    bm.faces.ensure_lookup_table()
    if todel:
        bmesh.ops.delete(bm,geom=[bm.faces[i] for i in todel],context='FACES')
    if source in ['Color_F03','Color_M04','Color_M08']:
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00007)
        bm.normal_update()
        edges=[e for e in bm.edges if e.is_manifold and .57<e.calc_face_angle(0)<2.78 and e.calc_length()>.065]
        if edges:bmesh.ops.bevel(bm,geom=edges,offset=.006,segments=3,clamp_overlap=True,affect='EDGES')
    bm.to_mesh(m);bm.free()
    m.update()
    if source in ['Color_M07','Color_M06','Color_F03','Color_M08','Color_M04']:
        for f in m.polygons:f.use_smooth=False
    o.name='JB '+source
    if source in ('Translucent_Glass_Gray_1_0','Color_002_1','Color_F03','Color_M07'):
        print(source,[(round(min(d),3),round(max(d),3)) for d in zip(*[T(v.co) for v in m.vertices if v.co.x>0])])
for i,w in enumerate(rolling):
    c=centres[i]
    rr=radii[i]
    for j,q in enumerate(w.v):
        w.v[j]=(q[0],q[1]*.354/rr,q[2]*.354/rr)
    obj=w.finish((math.copysign(.704 if i<2 else .698,c.x),.354,-c.y+delta(-c.y)))
    obj['wheel']=True;obj['corner']=w.name;obj['front']=i>=2;obj['radius']=.354
    print('Wheel',w.name,len(w.f))
if '--probe' in sys.argv:sys.exit(0)

detail=Batch('Sierra details')
shell=bpy.data.objects['JB Color_F03'].data
skin=BVHTree.FromPolygons([T(v.co) for v in shell.vertices],[list(f.vertices) for f in shell.polygons])
for s in (-1,1):
    for axle in (front+shift,rear-shift):
        # Recessed wheel well with a return lip to occlude the chassis cavity.
        wheelhouse=[(-.425,.344),(-.425,.691),(-.345,.909),(-.294,.94),(.292,.94),(.375,.855),(.415,.683),(.415,.344)]
        loops=[]
        for x in [.446,.726]:
            loops.append([detail.vertex((s*x,y,axle+z)) for z,y in wheelhouse])
        detail.face(loops[0],black)
        for k in range(7):
            detail.face([loops[0][k],loops[0][k+1],loops[1][k+1],loops[1][k]],rubber)
    for line in [
       [(.731,1.108),(.685,1.047),(.675,.916),(.655,.73),(.647,.539),(.626,.489),(.565,.478),(-.478,.478),(-.55,.519),(-.571,1.107)],
       [(1.679,1.111),(.8,1.113),(.744,1.113)]]:
        project(detail,skin,[(s*.99,y,z) for z,y in line],(-s,0,0),.003,black)
    # Durable side rubbing strip, sill and rain gutter.
    detail.pipe([(s*.737,.37,z) for z in (-.545,.001,.703)],.036,trim,10)
    detail.pipe([(s*.745,.392,z) for z in (-.55,.001,.695)],.009,steel)
    detail.pipe([(s*.634,1.681,z) for z in (-1.432,-.16,.416)],.017,trim,8)
    # Headlight buck with dark chrome bezel, pupil, DRL and optic ribs.
    centre=(s*.481,.93,1.676)
    axis=(0,0,1)
    detail.lathe(centre,axis,[(.085,-.034),(.114,-.026),(.114,.004),(.106,.011),(.097,.009)],trim)
    detail.lathe(centre,axis,[(.07,-.009),(.096,.003),(.096,.009),(.084,.014),(.069,.016)],steel)
    detail.lathe(centre,axis,[(.081,.013),(.09,.01),(.091,.015),(.086,.018),(.081,.017)],led)
    detail.lathe(centre,axis,[(.074,.009),(.071,.018),(.057,.025),(.035,.031)],glass,48,False)
    detail.lathe(centre,axis,[(.038,.029),(.035,.035),(.028,.039)],led,32,False)
    detail.pipe([(s*.481+x,.911,1.708) for x in [-.058,.058]],.005,alloy)
    detail.lathe((s*.621,1.001,1.681),axis,[(.039,-.012),(.036,.004),(.029,.01)],amber,32,False)
    fog=(s*.631,.62,1.729)
    detail.lathe(fog,axis,[(.045,-.048),(.067,-.03),(.065,.017),(.054,.022),(.047,.017)],trim,32)
    detail.lathe(fog,axis,[(.048,.013),(.043,.024),(.032,.026)],glass,32,False)
    detail.lathe(fog,axis,[(.021,.025),(.018,.028)],led,24,False)
    # Keep the original rectangular mirrors. Add the repeater on the front.
    detail.pipe([(s*.724,1.284,.519),(s*.807,1.284,.529)],.005,alloy)
    detail.pipe([(s*.728,1.005,.827),(s*.731,1.005,.903)],.014,amber)
    # Wheel flares and exposed hinge/fastener detail.
    for z in (.975,1.21,1.44,-.817,-1.05,-1.25):
        detail.lathe((s*.801,.893,z),(s,0,0),[(.012,-.014),(.011,.005)],steel,8,False)
    for y in (.63,.99):
        detail.pipe([(s*.726,y-.03,.669),(s*.726,y+.03,.669)],.013,trim)
    # Rear red running light strips in the bumper.
    for y in (.552,.622):
        detail.pipe([(s*.415,y,-1.615),(s*.613,y,-1.615)],.011,red)
detail.finish()
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(output/'jimny-jb74.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(output/'jimny-jb74.glb'),export_format='GLB',export_extras=True,export_yup=True)

