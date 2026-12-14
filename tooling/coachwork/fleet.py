"""Second pass over the existing detailed GLBs. Keep the four independent corner rigs."""
import bpy,bmesh,sys,math
from math import sin,cos,tau,pi
from pathlib import Path
from mathutils import Vector as V,Matrix
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
from shapes import Batch,B,T,material,steel,trim,alloy,led,red,glass,black,project,rubber
name=sys.argv[1]
src='passat.opt' if name=='passat' else name
output=Path.cwd()/'outputs/coachwork'
bpy.ops.import_scene.gltf(filepath=str(output/(src+'-source.glb')))
objs=list(bpy.context.scene.objects)
led['lightRole']='headlight'
red['lightRole']='brake'
for m in bpy.data.materials:
    if m.name in ['paccat_fara','paccat_hod','paccat_fogn']:m['lightRole']='headlight'
    if m.name.endswith('headlight reflectors'):
        # Keep the optical bucket reflective, light only its emitters.
        if m.get('lightRole'):del m['lightRole']
        p=m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Emission Strength'].default_value=0
        p.inputs['Metallic'].default_value=.79
        p.inputs['Roughness'].default_value=.18
    if m.name=='paccat_red_glc':m.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=0
    if m.name in ('Cayman tail lights','Golf tail lights'):
        if 'lightRole' in m:del m['lightRole']
        p=m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value=(.115,.0013,.003,1)
        p.inputs['Roughness'].default_value=.16
        p.inputs['Metallic'].default_value=.34
        p.inputs['Emission Strength'].default_value=0
    if m.name=='Golf alloy wheels':
        p=m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value=(.235,.255,.273,1)
        p.inputs['Metallic'].default_value=.66

def isolate(mesh,caliper):
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if mesh.materials[f.material_index].name=='PassatTyre' or (mesh.materials[f.material_index].name=='PassatCaliper')!=caliper],context='FACES')
    bm.to_mesh(mesh);bm.free();mesh.update()

# Separate the CC calipers from the rotating wheel prototype. Bake the half
# turn of the opposite-side copy into its geometry, keeping the roll axis +X.
if name=='passat':
    for obj in [o for o in objs if o.get('wheel')]:
        fix=obj.copy()
        bpy.context.collection.objects.link(fix)
        fix.data=obj.data.copy()
        obj.data=obj.data.copy()
        isolate(fix.data,True);isolate(obj.data,False)
        obj['corner']=obj.name;obj['radius']=.3210767
        fix.name='Caliper '+obj.name
        del fix['wheel'];del fix['front']
        fix['caliperFor']=obj.name
        for o in [obj,fix]:
            o.data.transform(o.matrix_world.to_3x3().to_4x4())
            o.matrix_world=Matrix.Translation(o.location)
    bpy.context.view_layer.update()

def collect(match):
    verts=[];faces=[]
    for o in objs:
        if o.type!='MESH' or o.parent or o.get('wheel'):continue
        valid={i for i,m in enumerate(o.data.materials) if match(m.name,o.name)}
        if not valid:continue
        start=len(verts)
        faces.extend(tuple(i+start for i in f.vertices) for f in o.data.polygons if f.material_index in valid)
        verts.extend(T(o.matrix_world@v.co) for v in o.data.vertices)
    assert faces,name
    return BVHTree.FromPolygons(verts,faces)
lens=collect(lambda m,n:'headlight lenses' in m or 'clear lamp lenses' in m or 'Glass_paccat_hea' in n)
tail=collect(lambda m,n:('tail lights' in m or 'brake lights' in m or 'Glass_paccat_tai' in n))
detail=Batch(name+' lamps and trim')
# Points run along the glass envelope. A ray miss never bridges empty space.
fronts={
 'golf': [[(.403,.652),(.525,.634),(.623,.639),(.694,.652),(.761,.70),(.821,.755)]],
 'passat': [[(.467,.585),(.568,.559),(.693,.575),(.77,.618),(.805,.683)]],
 'cayman': [[(.503,.622),(.533,.589),(.599,.578),(.656,.618)]],
 'univ': [[(.344,.72),(.541,.727),(.674,.744),(.777,.779),(.826,.792)]]}
backs={
 'golf': [[(.35,.934),(.593,.93),(.68,.929),(.73,.9)],[(.42,.894),(.595,.873),(.66,.855),(.721,.861),(.736,.89)]],
 'passat': [[(.53,.829),(.636,.867),(.738,.861),(.755,.799),(.689,.761),(.57,.766)]],
 'cayman': [[(.497,.723),(.57,.766),(.645,.792),(.728,.785),(.785,.759)],[(.511,.684),(.597,.68),(.696,.681),(.778,.691)]],
 'univ': [[(0,.847),(.412,.849),(.655,.857),(.802,.906)]]}
for s in [-1,1]:
    def trace(tree,paths,fwd,mat):
        for path in paths:
            project(detail,tree,[(s*x,y,2.52*fwd) for x,y in path],(0,0,-fwd),.005,mat,spacing=.006,offset=.002)
    trace(lens,fronts[name],1,led)
    if name in ['golf','cayman']:
        # A smoked divider and the reverse-light insert follow the doubly curved glass.
        clear=[(.501,.71),(.6,.717),(.71,.726),(.779,.735)] if name=='cayman' else [(.416,.91),(.515,.902),(.615,.897),(.666,.894)]
        for radius,depth,finish in [(.016,.002,black),(.009,.013,steel)]:
            project(detail,tail,[(s*x,y,-2.52) for x,y in clear],(0,0,1),radius,finish,spacing=.004,offset=depth)
        for path in backs[name]:
            project(detail,tail,[(s*x,y,-2.52) for x,y in path],(0,0,1),.009,red,spacing=.005,offset=.003)
    else:
        trace(tail,backs[name],-1,red)
    if name in ['golf','cayman']:
        # Projector and a machined retaining collar sit just behind the cover.
        for x,y,r in ([(.577,.669,.049)] if name=='cayman' else [(.547,.686,.028),(.674,.694,.029)]):
            hit,n,_,_=lens.ray_cast((s*x,y,2.5),(0,0,-1),1)
            if hit is None:continue
            if n.z<0:n=-n
            p=hit-n*.012
            detail.lathe(p,n,[(r*.65,-.026),(r,-.025),(r,.003),(r*.85,.008),(r*.65,.006)],alloy,36)
            detail.lathe(p,n,[(r*.75,.002),(r*.67,.009),(r*.46,.013)],glass,36,False)
            detail.lathe(p,n,[(r*.39,.013),(r*.337,.015)],led,28,False)
    if name=='passat':
        for j in range(8):
            x=.493+j*.026
            pos,n,*_=lens.ray_cast((s*x,.604,2.42),(0,0,-1))
            if pos:detail.lathe(pos,n,[(.006,-.009),(.005,.002)],led,10,False)
    if name=='univ':
        for j in range(4):
            x=.56+j*.039
            trace(lens,[[(x,.715),(x+.018,.744)]],1,led)
if detail.v:detail.finish()

# Measured wheel rims and vented brake hubs. The highlight rings and hub
# hardware are in wheel coordinates and independently follow each axle.
for obj in [o for o in objs if o.get('wheel')]:
    s=1 if obj.location.x>0 else -1
    r=obj['radius']
    w=Batch('Wheel finish '+obj.name)
    offset,rim={'golf':(.123,.249),'cayman':(.123,.233),'passat':(.108,.228),'univ':(.11,.241)}[name]
    if name=='cayman' and not obj['front']:offset=.133
    if name=='passat':
        # Reuse the wheel mesh as a child of a named, unscaled corner pivot.
        pivot=bpy.data.objects.new('Steer '+obj.name,None)
        bpy.context.collection.objects.link(pivot)
        pivot.location=obj.location
        for key in ['wheel','front','radius','corner']:
            pivot[key]=obj[key];del obj[key]
        obj.parent=pivot;obj.location=(0,0,0);obj=pivot
    axis=(s,0,0)
    w.lathe((0,0,0),axis,[(rim-.004,offset-.015),(rim+.007,offset-.01),(rim+.005,offset+.002),(rim,offset+.003)],steel if name=='univ' else alloy,72)
    # Each cap is connected back into the casting.
    hub=offset-{'cayman':.021,'golf':.013,'passat':.015,'univ':.021}[name]
    for j in range(5):
        a=j*tau/5
        w.lathe((0,.052*cos(a),.052*sin(a)),axis,[(.008,hub-.046),(.008,hub),(.006,hub+.004)],steel,6,False)
    if name=='passat':
        # Continuous carcass and recessed circumferential grooves instead of
        # disconnected tread strips. Section dimensions in metres (235/40 R18).
        bead=[(.229,-.091),(.239,-.107),(.255,-.115),(.276,-.1175),(.299,-.114),(.312,-.107),(.319,-.094)]
        profile=bead.copy()
        for x in [-.069,-.024,.024,.069]:
            profile.extend([(r,x-.006),(r-.001,x-.004),(r-.006,x-.003),(r-.006,x+.003),(r-.001,x+.004),(r,x+.006)])
        profile.extend((rad,-x) for rad,x in reversed(bead))
        w.lathe((0,0,0),axis,profile,rubber,80)
    for k in range(0 if name=='passat' else 3):
        x=(k-1)*.056
        w.lathe((0,0,0),axis,[(r-.004,x-.003),(r+.0006,x-.002),(r+.0006,x+.002),(r-.004,x+.003)],black,72)
    w.finish().parent=obj
# Bake static transforms only. Preserve named nodes for steering and brakes.
for o in bpy.context.scene.objects:
    if o.type!='MESH' or o.parent or o.get('caliperFor'):continue
    if not o.matrix_world.is_identity:
        if o.data.users>1:o.data=o.data.copy()
        o.data.transform(o.matrix_world)
        o.matrix_world=Matrix.Identity(4)
bpy.context.view_layer.update()
path=output/(name+'-gt')
bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix('.blend')),compress=True)
bpy.ops.export_scene.gltf(filepath=str(path.with_suffix('.glb')),export_format='GLB',export_extras=True,export_yup=True)

