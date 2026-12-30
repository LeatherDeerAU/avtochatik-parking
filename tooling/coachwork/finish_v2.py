"""Generate paint UVs and sample local AO, in metres in the Blender scene.
Paint and external mouldings share a linear UV atlas. The master cage is
excluded from both occlusion and export. Bake before running paint.mjs.
"""
import bpy
import math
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
# Separate material islands can reuse UV0 without consuming paint texels.
# Axis projection fixes the lettering to the wheel, including when it steers.
# The centre of the tyre image is reserved for radial tread (height vs depth).
for ob in bpy.context.view_layer.objects:
    if ob.type!='MESH':continue
    mesh=ob.data
    names={'Tyre','Rear spare','Optical polycarbonate','Ruby cover'}
    if not any(m.name in names for m in mesh.materials):continue
    layer=mesh.uv_layers.active or mesh.uv_layers.new(name='Surface')
    radius=ob.get('radius',.345 if model=='jimny-jb74' else .3305)
    for face in mesh.polygons:
        mat=mesh.materials[face.material_index].name
        if mat not in names:continue
        on_tread=False
        if mat in ('Tyre','Rear spare'):
            def radial(p):
                if mat=='Tyre':return math.hypot(p.y,p.z)
                return math.hypot(p.x+(0 if model=='jimny-jb74' else .081),p.z-(.934 if model=='jimny-jb74' else .84))
            on_tread=min(radial(mesh.vertices[i].co) for i in face.vertices)>.928*radius
        for loop in face.loop_indices:
            p=mesh.vertices[mesh.loops[loop].vertex_index].co
            if mat=='Tyre':
                x=p.y*(1 if ob['corner'][1]=='L' else -1)
                y=p.z
            elif mat=='Rear spare':
                x=-p.x-(0 if model=='jimny-jb74' else .081)
                y=p.z-(.934 if model=='jimny-jb74' else .84)
            else:
                # 96-mm repeat with no seam across a lens.
                layer.uv[loop].vector=(p.x/.096,p.z/.096)
                continue
            r=math.hypot(x,y)/radius
            if on_tread:
                u=.5+.16*max(-1,min(1,(r-.979)*44))
                v=.5+.115*y/radius
            else:
                u,v=.5+.48*x/radius,.5+.48*y/radius
            layer.uv[loop].vector=(u,v)
# Keep the position stream for paint and mud. Both bodies use a separate
# texel bake of local visibility after saving the unmodified materials.
samples=array('f')
for ob in targets:
    mesh=ob.data
    mesh.calc_loop_triangles()
    uv=mesh.uv_layers.active
    for face in mesh.loop_triangles:
        if mesh.materials[face.material_index].name not in paint:continue
        for loop in face.loops:
            idx=mesh.loops[loop].vertex_index
            p=ob.matrix_world@mesh.vertices[idx].co
            n=(ob.matrix_world.to_3x3().inverted().transposed()@mesh.corner_normals[loop].vector).normalized()
            u,v=uv.uv[loop].vector
            samples.extend([u,1-v,1,p.x,p.z,-p.y,n.z])
with open(output/(model+'.occlusion'),'wb') as f:samples.tofile(f)
print('AO triangles',len(samples)//21)
assert len(samples)>50000
bpy.ops.wm.save_as_mainfile(filepath=str(output/(model+'-v2.blend')),compress=True)
bpy.ops.export_scene.gltf(filepath=str(output/(model+'.glb')),export_format='GLB',export_extras=True,export_yup=True,use_visible=True)

def bake_contacts(size):
    import numpy as np
    # Evaluate a compact hemisphere on the actual skin. No floor, lighting,
    # construction cage, rolling gear or suspension in the static shadow.
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    if '--optix' in argv:
        prefs=bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type='OPTIX'
        prefs.refresh_devices()
        for device in prefs.devices:device.use=device.type=='OPTIX'
        scene.cycles.device='GPU' if any(d.use for d in prefs.devices) else 'CPU'
    scene.cycles.samples=1
    scene.cycles.use_denoising=False
    scene.cycles.seed=47
    dim=size*2
    image=bpy.data.images.new('Contact visibility',width=dim,height=dim,
                              float_buffer=True,is_data=True,alpha=False)
    material=bpy.data.materials.new(name='Local visibility')
    material.use_nodes=True
    nodes=material.node_tree.nodes
    link=material.node_tree.links.new
    ao=nodes.new('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value=.073
    ao.samples=96
    emission=nodes.new('ShaderNodeEmission')
    link(ao.outputs['AO'],emission.inputs[0])
    link(emission.outputs[0],nodes['Material Output'].inputs[0])
    texture=nodes.new('ShaderNodeTexImage')
    texture.image=image
    nodes.active=texture
    bpy.ops.object.select_all(action='DESELECT')
    for obj in bpy.context.view_layer.objects:
        if obj.type!='MESH':continue
        if obj.get('wheel') or obj.get('caliperFor') or obj.get('suspension'):
            obj.hide_render=True
            continue
        for slot in obj.material_slots:
            if slot.name in paint:
                slot.material=material
                obj.select_set(True)
                bpy.context.view_layer.objects.active=obj
    # Only the three paint/trim slots have an active target. All stationary
    # meshes can occlude them, including the seals and door furniture.
    result=bpy.ops.object.bake(type='EMIT',use_clear=True,margin_type='EXTEND',margin=6)
    if 'FINISHED' not in result:raise RuntimeError('Body contact bake failed')
    pixels=np.empty(dim*dim*4,dtype=np.float32)
    image.pixels.foreach_get(pixels)
    # Blender pixels are bottom-up. Resolve the 2x bake in linear space.
    # The 4-tap tent stays inside the island padding (also at the atlas edge).
    visibility=pixels.reshape(dim,dim,4)[::-1,:,0]
    for axis in (0,1):
        a=np.moveaxis(visibility,axis,0)
        a=np.pad(a,((1,1),(0,0)),mode='edge')
        a=(a[:-3:2]+3*a[1:-2:2]+3*a[2:-1:2]+a[3::2])*.125
        visibility=np.moveaxis(a,0,axis)
    assert visibility.shape==(size,size) and np.isfinite(visibility).all()
    assert (visibility>.9).sum()>size*size*.05
    visibility.astype('<f4').tofile(output/(model+'.ao'))

bake_contacts(1024)
