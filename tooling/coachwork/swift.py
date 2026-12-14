"""Rebuild the ZC33S from the CC BY DisneyCars source. Run from swift-world."""
import bpy, bmesh, math, sys
from pathlib import Path
from math import cos, sin, pi, tau
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
root=Path.cwd()
output=root/'outputs/coachwork'
output.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.import_scene.gltf(filepath=str(root/'dist/assets/models/swift.glb'))
parts={int(o.data.name.split('_')[1]):o for o in bpy.context.scene.objects if o.type=='MESH'}
pts=[o.matrix_world@V(v) for o in parts.values() for v in o.bound_box]
lo=V([min(d) for d in zip(*pts)])
hi=V([max(d) for d in zip(*pts)])
origin=(lo+hi)/2
origin.z=lo.z
scale=3.89/(hi.y-lo.y)
from shapes import B, T, Batch, project, black, trim, alloy, steel, rubber, stitch, led, red, glass, cloth
def remove(o):bpy.data.objects.remove(o,do_unlink=True)
for k,o in parts.items():
    transform=Matrix.Scale(scale,4)@Matrix.Translation(-origin)@o.matrix_world
    o.parent=None
    o.matrix_world=Matrix.Identity(4)
    o.data.transform(transform)
    o.name='Source %02d'%k
for o in list(bpy.context.scene.objects):
    if o.type!='MESH': remove(o)

def surface(indices):
    verts=[];faces=[]
    for k in indices:
        m=parts[k].data
        faces.extend([tuple(i+len(verts) for i in p.vertices) for p in m.polygons])
        verts.extend([T(v.co) for v in m.vertices])
    return BVHTree.FromPolygons(verts,faces)
if '--probe' in sys.argv:
    for k in (5,8,9,12,15,16,17,23,28,34,35,36,37,48,52,54):
        a=[T(v.co) for v in parts[k].data.vertices]
        print(k,[[round(op(pts),3) for pts in zip(*a)] for op in (min,max)])
    a=surface([23,37,48]); b=surface([5,8,9,12,17,28,35])
    for y in (.22,.32,.36,.4,.45,.5,.56,.61,.64,.68,.72,.76,.8,.84):
        print(y,[(x,round(p.z,3) if p else None) for x in (0,.12,.19,.28,.36,.41,.46,.5,.56,.62,.68,.74,.78) if (p:=(a if y>=.61 else b).ray_cast((x,y,2.1),(0,0,-1))[0])])
    sys.exit(0)


# Maintain coincident seam positions between authored meshes. Project internal
# edge midpoints on endpoint tangent planes, with a limiter for thin slivers.
def refine(o,passes):
    bm=bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00004)
    bm.normal_update()
    for e in bm.edges:
        e.smooth=e.is_manifold and e.calc_face_angle(0)<.58
    for _ in range(passes):
        limits={}
        for e in bm.edges:
            if not e.smooth or not e.is_manifold: continue
            u,v=e.verts
            if any(not l.smooth for l in u.link_edges) or any(not l.smooth for l in v.link_edges):continue
            d=v.co-u.co
            bend=(v.normal.dot(d)*v.normal-u.normal.dot(d)*u.normal)*.113
            if bend.length>min(.004,d.length*.058):continue
            mid=(u.co+v.co)*.5
            limits[tuple(round(x,6) for x in mid)]=bend
        added=bmesh.ops.subdivide_edges(bm,edges=list(bm.edges),cuts=1,use_grid_fill=True)
        for v in added['geom_split']:
            if isinstance(v,bmesh.types.BMVert):
                delta=limits.get(tuple(round(x,6) for x in v.co))
                if delta:v.co+=delta
        bm.normal_update()
    for f in bm.faces:f.smooth=True
    bm.to_mesh(o.data)
    bm.free()
    if o.data.has_custom_normals:
        bpy.context.view_layer.objects.active=o
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    o.data.update()
for i in [10,11,12,13,14,15,16,36]:
    refine(parts[i],2 if i in (12,15,36) else 1)
for k in range(52,56):remove(parts.pop(k))
for k,name in {10:'Roof spoiler',11:'Rear bumper',12:'Front bumper',13:'Roof skin',14:'Mirror caps',15:'Side stampings',16:'Handles',36:'Bonnet',37:'Glazing',23:'Lamp housings',48:'Light atlas'}.items():parts[k].name=name

# Lightweight mesh construction in car coordinates x-right, y-up, z-forward.
# All new geometry is authored in metres then rotated into Blender's Z-up frame.
yellow=bpy.data.materials['New_Material'].node_tree.nodes.get('Principled BSDF')
yellow.inputs['Base Color'].default_value=(1,.69,.006,1)
yellow.inputs['Roughness'].default_value=.235
yellow.inputs['Metallic'].default_value=.24
# 195/45 R17 tyres. Five split spokes and polished faces with a graphite barrel.
# Build once per side, reuse the mesh on the second axle.
def rolling(side):
    w=Batch('Wheel')
    axis=(side,0,0)
    def ring(profile,mat,n=64):w.lathe((0,0,0),axis,profile,mat,n)
    profile=[(.215,-.083),(.229,-.093),(.262,-.0975),(.287,-.091),(.299,-.08),(.3036,-.068)]
    for x in [-.055,-.019,.019,.055]:
        profile += [(.3036,x-.003),(.3,x-.002),(.3,x+.002),(.3036,x+.003)]
    profile += [(.3036,.068),(.299,.08),(.287,.091),(.262,.0975),(.236,.095),(.221,.09),(.215,.083)]
    ring(profile,rubber,80)
    for r in (.231,.271,.28):ring([(r,.097),(r+.0015,.098),(r+.0025,.097),(r,.095)],rubber)
    ring([(.205,-.082),(.216,-.082),(.222,.087),(.217,.091),(.205,.083)],trim)
    ring([(.208,.083),(.218,.087),(.222,.09),(.219,.093),(.209,.092)],alloy,80)
    ring([(.051,.025),(.145,.025),(.146,.037),(.14,.04),(.051,.04)],steel)
    ring([(.02,.022),(.067,.022),(.081,.078),(.067,.09),(.02,.09)],trim,40)
    w.lathe((0,0,0),axis,[(.033,.087),(.031,.095)],alloy,32,False)
    w.lathe((0,0,0),axis,[(.026,.095),(.025,.096)],trim,32,False)
    for i in range(5):
        a=tau*i/5
        for branch in (-1,1):
            # swept split spoke. Each station is radius, angle, width and dish.
            prev=None
            for r,t,h,d in [(.048,.08,.019,.088),(.081,.16,.017,.094),(.112,.341,.015,.098),(.16,.396,.014,.097),(.192,.312,.013,.094),(.214,.237,.016,.091)]:
                t=a+t*branch
                ringIds=[w.vertex((side*(d+depth),r*cos(t)-y*sin(t),r*sin(t)+y*cos(t))) for y,depth in [(-h,-.03),(h,-.03),(h,-.004),(h*.77,0),(-h*.77,0),(-h,-.004)]]
                if prev:
                    for j in range(6):
                        k=(j+1)%6
                        w.face([prev[j],prev[k],ringIds[k],ringIds[j]],alloy if j==3 else trim)
                else:w.face(ringIds,trim)
                prev=ringIds
            w.face(prev,trim)
        w.lathe((0,.047*cos(a),.047*sin(a)),axis,[(.009,.088),(.009,.096),(.007,.098)],alloy,6,False)
    for i in range(44):
        a=tau*i/44
        w.pipe([(side*.001,.304*cos(a),.304*sin(a)),(side*.063,.303*cos(a+.042),.303*sin(a+.042))],.0011,black,4)
        w.pipe([(side*-.063,.303*cos(a+.042),.303*sin(a+.042)),(0,.304*cos(a),.304*sin(a))],.0011,black,4)
    return w.finish()
for side in [-1,1]:
    master=rolling(side)
    for front in (True,False):
        obj=master if front else master.copy()
        if not front:bpy.context.collection.objects.link(obj)
        obj.name='Roll_'+('F' if front else 'R')+('P' if side>0 else 'N')
        obj.location=B((side*(.755 if front else .76),.3036,1.10 if front else -1.35))
        obj['wheel']=True;obj['front']=front;obj['corner']=obj.name;obj['radius']=.3036
        cal=Batch('Carrier_'+obj.name)
        cal.pipe([(.042*side,.135*cos(a),.135*sin(a)) for a in [1.1,1.3,1.5,1.7,1.9]],.022,steel,8)
        fix=cal.finish(T(obj.location));fix['caliperFor']=obj.name


# Trace panel grooves on the refined shell, following the local curvature.
body=surface([15,12,11,36,13])
lamp=surface([23,37])
detail=Batch('Coachwork')
for s in (-1,1):
    for line in [
        [(1.0,.994),(.966,.975),(.872,.946),(.791,.897),(.767,.812),(.743,.595),(.721,.344),(.707,.259),(.677,.24),(-.694,.24),(-.738,.26),(-.92,.563),(-1.04,.681),(-1.126,.815),(-1.169,1.033)],
        [(-.39,1.002),(-.406,.9),(-.399,.693),(-.383,.55),(-.354,.443),(-.34,.27)]]:
        project(detail,body,[(s*1.04,y,z) for z,y in line],(-s,0,0),.00205,black)
    if s==1:
        project(detail,body,[(1.05,.757+.079*cos(i*tau/44),-1.383+.079*sin(i*tau/44)) for i in range(45)],(-1,0,0),.002,black)
    project(detail,body,[(s*x,1.21,z) for x,z in [(0,1.735),(.16,1.728),(.335,1.702),(.464,1.668),(.54,1.565),(.61,1.404),(.648,1.226),(.67,1.112),(.701,1.045)]],(0,-1,0),.00185,black)
    detail.pipe([(s*x,y,z) for x,y,z in [(.804,.203,.768),(.857,.196,.715),(.865,.185,.646),(.866,.184,-.88),(.855,.2,-.979)]],.018,trim,8)
    # Cold white signature tracing the lens, integrated projector and fog unit.
    for line in [[(.486,.666),(.507,.649),(.545,.641),(.595,.648),(.627,.662),(.656,.698),(.694,.739)],[(.536,.715),(.574,.75),(.618,.773),(.687,.797),(.744,.802)]]:
        project(detail,lamp,[(s*x,y,2.1) for x,y in line],(0,0,-1),.006,led,spacing=.007,offset=.003)
    centre=(s*.593,.698,1.724)
    n=(s*.42,.36,.83)
    detail.lathe(centre,n,[(.039,-.026),(.059,-.02),(.055,.007),(.048,.014),(.039,.01)],alloy,36)
    detail.lathe(centre,n,[(.038,-.012),(.039,.008),(.032,.016),(.017,.02)],glass,36,False)
    detail.lathe(centre,n,[(.021,.015),(.019,.022)],led,32,False)
    fog=(s*.666,.356,1.744)
    detail.lathe(fog,(s*.266,.08,1),[(.045,-.022),(.067,-.02),(.063,.008),(.054,.012),(.044,.008)],trim,32)
    detail.lathe(fog,(s*.266,.08,1),[(.046,0),(.04,.011),(.027,.016)],glass,32,False)
    detail.lathe(fog,(s*.266,.08,1),[(.02,.016),(.016,.017)],led,20,False)
    # Diffuser outlets with rolled edges and a recessed black bore.
    exhaust=(s*.5155,.315,-1.918)
    detail.lathe(exhaust,(0,0,-1),[(.045,-.068),(.054,-.057),(.054,.021),(.052,.026),(.047,.026),(.045,.023)],alloy,36)
    detail.lathe(exhaust,(0,0,-1),[(.046,-.06),(.046,.021)],black,36,False)
    # Front bucket, wing bolsters, piping, headrest and headrest stays.
    for t in [-1,1]:
        detail.pipe([(s*.348+t*.168,.52,-.168),(s*.348+t*.195,.71,-.214),(s*.348+t*.191,.907,-.24),(s*.348+t*.125,1.062,-.286)],.072,cloth,10)
        detail.pipe([(s*.348+t*.149,.607,-.119),(s*.348+t*.171,.725,-.146),(s*.348+t*.162,.919,-.177),(s*.348+t*.096,1.05,-.221)],.004,stitch)
        detail.pipe([(s*.348+t*.068,1.0,-.294),(s*.348+t*.068,1.17,-.319)],.009,steel)
    detail.pipe([(s*.348-.084,1.166,-.324),(s*.348+.084,1.166,-.324)],.093,cloth,12)
    detail.pipe([(s*.348-.078,1.171,-.23),(s*.348+.078,1.171,-.23)],.006,stitch)
    detail.pipe([(s*.348+t*.165,.87,-.307) for t in (-1,1)],.164,cloth,14)
    # Frame the side window and the concealed rear door latch.
    belt=surface([0,15,37])
    project(detail,belt,[(s*1.04,y,z) for z,y in [(.712,.946),(-.49,.995),(-1.019,1.035)]],(-s,0,0),.005,trim)
    project(detail,belt,[(s*1.04,1.055,-1.044),(s*1.04,1.177,-1.066)],(-s,0,0),.013,trim,offset=.003)
# Recessed lower grille. Honeycomb fillets at varying depths, below the plate.
for j in range(4):
    y=.305+j*.022
    for i in range(-9,10):
        x=(i+.5*(j%2))*.041
        if abs(x)+.024>.386+(.026*j):continue
        if abs(x)<.157 and y>.327:continue
        path=[]
        for k in range(7):
            a=tau*k/6+pi/2
            u=x+.023*cos(a)
            path.append((u,y+.014*sin(a),1.887-.219*u*u))
        detail.pipe(path,.0022,trim,4)
# Rear lamp light guides, projected onto the outside of the original cluster.
rear=surface([19,37,48])
for s in [-1,1]:
    for path in [[(.611,.907),(.699,.915),(.759,.891),(.774,.858),(.763,.774),(.741,.733),(.657,.729)],[(.657,.774),(.713,.775),(.736,.826)]]:
        project(detail,rear,[(s*x,y,-2.14) for x,y in path],(0,0,1),.0075,red,spacing=.008,offset=.002)
detail.finish()
atlas=parts[48].data
tail=atlas.materials[0].copy()
tail.name='ZC rear lens'
atlas.materials.append(tail)
for poly in atlas.polygons:
    if poly.center.y>0:poly.material_index=1
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(output/'swift-zc33s.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(output/'swift-zc33s.glb'),export_format='GLB',export_extras=True,export_yup=True,export_image_format='AUTO')

