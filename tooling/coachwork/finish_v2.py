"""Generate paint UVs and sample local AO, in metres in the Blender scene.
Run under the same bpy as pajero.py or jimny.py. Paint and external mouldings share a linear UV atlas. Only objects in the
active layer participate, excluding the master cage from occlusion and export.
"""
import bpy
import math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from array import array
from pathlib import Path
from sys import argv

model=argv[-1]
assert model in ('pajero-h58a','jimny-jb74')
output=Path('outputs/coachwork').resolve()
bpy.ops.wm.open_mainfile(filepath=str(output/(model+'.blend')),load_ui=False,use_scripts=False)
bpy.context.preferences.filepaths.save_version=0
paint={'H58A White Pearl','H58A pearl cladding','Color_F03','Grained polymer','Obsidian roof'}
targets=[]
bpy.ops.object.select_all(action='DESELECT')
for ob in bpy.context.view_layer.objects:
    if ob.type!='MESH' or not any(m.name in paint for m in ob.data.materials):continue
    targets.append(ob)
    ob.select_set(True)
    mesh=ob.data
    if not mesh.uv_layers:mesh.uv_layers.new(name='Coat')
    for f in mesh.polygons:f.select=False
    for v in mesh.vertices:v.select=False
    for e in mesh.edges:e.select=False
    for f in mesh.polygons:
        if mesh.materials[f.material_index].name in paint:f.select=True
bpy.context.view_layer.objects.active=targets[0]
bpy.context.scene.tool_settings.mesh_select_mode=(False,False,True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.smart_project(angle_limit=math.radians(65),island_margin=.0036,
                         area_weight=.35,correct_aspect=False,scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
# All static and moving parts occlude light in the reference rest pose.
vertices=[];triangles=[]
for ob in bpy.context.view_layer.objects:
    if ob.type!='MESH':continue
    start=len(vertices);ob.data.calc_loop_triangles()
    vertices.extend(ob.matrix_world@v.co for v in ob.data.vertices)
    triangles.extend(tuple(start+i for i in t.vertices) for t in ob.data.loop_triangles)
tree=BVHTree.FromPolygons(vertices,triangles,all_triangles=True)
def coverage(p,n):
    t=n.orthogonal().normalized()
    b=n.cross(t)
    shadow=0
    count=20
    start=p+n*.0025
    for i in range(count):
        c=(i+.5)/count
        a=i*2.39996323
        d=n*math.sqrt(c)+(t*math.cos(a)+b*math.sin(a))*math.sqrt(1-c)
        hit=tree.ray_cast(start,d,.27)[3]
        if hit is not None:shadow+=1-hit/.27
    return 1-shadow/count
samples=array('f')
for ob in targets:
    mesh=ob.data
    uv=mesh.uv_layers.active
    cache={}
    for face in mesh.loop_triangles:
        if mesh.materials[face.material_index].name not in paint:continue
        for loop in face.loops:
            idx=mesh.loops[loop].vertex_index
            p=ob.matrix_world@mesh.vertices[idx].co
            n=(ob.matrix_world.to_3x3().inverted().transposed()@mesh.corner_normals[loop].vector).normalized()
            key=(idx,*[round(x,2) for x in n])
            if key not in cache:cache[key]=coverage(p,n)
            u,v=uv.uv[loop].vector
            samples.extend([u,1-v,cache[key],p.x,p.z,-p.y,n.z])
    print('Paint',ob.name,'samples',len(cache))
with open(output/(model+'.occlusion'),'wb') as f:samples.tofile(f)
print('AO triangles',len(samples)//21)
assert len(samples)>50000
bpy.ops.wm.save_as_mainfile(filepath=str(output/(model+'-v2.blend')),compress=True)
bpy.ops.export_scene.gltf(filepath=str(output/(model+'.glb')),export_format='GLB',export_extras=True,export_yup=True,use_visible=True)
