"""Make self-contained Cycles scenes from the completed game meshes and atlases.

This is a one-way preview step. Neither the backdrop nor the lights are present
in the source scenes used for AO, geometry checks or export.
"""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

OUT=Path('outputs/coachwork').resolve()
MAPS=Path('dist/assets/surface').resolve()
PAINT={'Color_F03':(.235,.19),'Grained polymer':(.66,.035),'Obsidian roof':(.23,.38),
       'H58A White Pearl':(.235,.125),'H58A pearl cladding':(.258,.105)}

def load_map(name):
    image=bpy.data.images.load(str(MAPS/(name+'.png')))
    image.colorspace_settings.name='Non-Color'
    # ORM alpha stores the mud mask, independently of RGB.
    image.alpha_mode='CHANNEL_PACKED'
    image.pack()
    image.filepath='//'+name+'.png'
    return image

def finish(mat,orm,normal):
    tree=mat.node_tree
    def node(kind,pos,label):
        n=tree.nodes.new('ShaderNode'+kind)
        n.location=pos
        n.label=label
        return n
    link=tree.links.new
    shader=tree.nodes.get('Principled BSDF')
    shader.location=(50,340)
    tree.nodes.get('Material Output').location=(430,340)
    paint=shader.inputs
    tex=node('TexImage',(-1010,370),'AO · Roughness · Metalness')
    tex.image=orm
    channels=node('SeparateColor',(-675,366),'ORM')
    link(tex.outputs['Color'],channels.inputs[0])
    ao=node('MixRGB',(-255,592),'Ambient occlusion')
    ao.blend_type='MULTIPLY'
    ao.inputs[0].default_value=.66
    ao.inputs[1].default_value=paint['Base Color'].default_value[:]
    link(channels.outputs[0],ao.inputs[2])
    link(ao.outputs[0],paint['Base Color'])
    for i,name in enumerate(('Roughness','Metallic')):
        factor=node('Math',(-254,80+235*i),name)
        factor.operation='MULTIPLY'
        factor.inputs[1].default_value=PAINT[mat.name][i]
        link(channels.outputs[i+1],factor.inputs[0])
        link(factor.outputs[0],paint[name])
    uv=node('TexCoord',(-1220,-140),'Coat UV')
    tiling=node('VectorMath',(-985,-137),'Paint grain ×8')
    tiling.operation='SCALE'
    tiling.inputs['Scale'].default_value=8
    link(uv.outputs['UV'],tiling.inputs[0])
    detail=node('TexImage',(-715,-131),'Paint normal')
    detail.image=normal
    link(tiling.outputs[0],detail.inputs[0])
    bump=node('NormalMap',(-255,-156),'Microstructure')
    bump.inputs['Strength'].default_value=.095 if mat.name=='Grained polymer' else .043
    link(detail.outputs[0],bump.inputs['Color'])
    link(bump.outputs[0],paint['Normal'])

def moulding(mat,maps):
    tree=mat.node_tree
    bs=tree.nodes['Principled BSDF']
    bs.location=(50,180)
    tree.nodes['Material Output'].location=(410,180)
    tyre=mat.name in ('Tyre','Rear spare')
    def image(name,y):
        t=tree.nodes.new('ShaderNodeTexImage')
        t.image=maps[name]
        t.location=(-920,y)
        return t.outputs['Color']
    bump=tree.nodes.new('ShaderNodeNormalMap')
    bump.location=(-254,-120)
    bump.inputs['Strength'].default_value=.82 if tyre else .24
    tree.links.new(image('sidewall-normal' if tyre else 'optic-normal',-160),bump.inputs['Color'])
    tree.links.new(bump.outputs[0],bs.inputs['Normal'])
    if tyre:
        grain=image('tyre-roughness',300)
        rough=tree.nodes.new('ShaderNodeMath')
        rough.operation='MULTIPLY'
        rough.location=(-250,154)
        rough.inputs[1].default_value=.85
        tree.links.new(grain,rough.inputs[0])
        tree.links.new(rough.outputs[0],bs.inputs['Roughness'])
        dust=tree.nodes.new('ShaderNodeMixRGB')
        dust.blend_type='MULTIPLY'
        dust.location=(-490,434)
        dust.inputs[0].default_value=1
        dust.inputs[1].default_value=tuple(x*1.25 for x in bs.inputs['Base Color'].default_value[:3])+(1,)
        tree.links.new(grain,dust.inputs[2])
        tree.links.new(dust.outputs[0],bs.inputs['Base Color'])

def studio(key,preview=False):
    bpy.ops.wm.open_mainfile(filepath=str(OUT/(key+'-v2.blend')),load_ui=False,use_scripts=False)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    scene=bpy.context.scene
    orm,normal=load_map(key+'-orm'),load_map('paint-normal')
    detail={k:load_map(k) for k in ('sidewall-normal','tyre-roughness','optic-normal')}
    PAINT['Grained polymer']=(.72,.05) if key=='jimny-jb74' else (.66,.035)
    for mat in bpy.data.materials:
        if mat.name in PAINT:finish(mat,orm,normal)
        if mat.name in ('Tyre','Rear spare','Optical polycarbonate','Ruby cover'):
            moulding(mat,detail)
        if mat.name in ('Solar glass','Privacy glass'):
            glass=mat.node_tree.nodes['Principled BSDF'].inputs
            glass['IOR'].default_value=1.45
            glass['Specular IOR Level'].default_value=.5
            glass['Metallic'].default_value=0
            glass['Coat Weight'].default_value=0
        if mat.name=='Interior herringbone':
            bs=mat.node_tree.nodes.get('Principled BSDF')
            bs.inputs['Sheen Weight'].default_value=.22
    stage=bpy.data.collections.new('Studio · render only')
    scene.collection.children.link(stage)
    def place(name,data,position):
        o=bpy.data.objects.new(name,data)
        stage.objects.link(o)
        o.location=position
        o.rotation_euler=(Vector((0,0,.83))-o.location).to_track_quat('-Z','Y').to_euler()
        o.hide_select=True
        return o
    camera=bpy.data.cameras.new('Portrait lens')
    camera.lens=60
    camera.shift_y=-.032
    scene.camera=place('Front three-quarter',camera,(5.83,-5.62,3.54))
    plane=bpy.data.meshes.new('Studio floor')
    plane.from_pydata([(-100,-100,0),(100,-100,0),(100,100,0),(-100,100,0)],[],[(0,1,2,3)])
    floor=place('Ground',plane,(0,0,-.0006))
    floor.rotation_euler=(0,0,0)
    mat=bpy.data.materials.new('Porcelain grey')
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.234,.266,.299,1)
    mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.56
    plane.materials.append(mat)
    if not scene.world:scene.world=bpy.data.worlds.new('Sweep')
    bg=scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value=(.44,.50,.58,1)
    bg.inputs['Strength'].default_value=.48
    for name,p,w,h,energy,tint in [
        ('Key',(4,-4.1,5.9),4.4,3.2,710,(1,.965,.927)),
        ('Roof',(-1,1,5.4),5.2,2.4,470,(1,1,1)),
        ('Edge',(-4.75,.78,3.8),4.9,.51,365,(.84,.92,1)),
        ('Belt line',(4.4,2.3,2.1),5.3,.54,235,(1,1,1)),
        ('Optics',(-3.4,-3.3,1.58),2.6,.64,119,(.93,.97,1))]:
        lamp=bpy.data.lights.new(name,'AREA')
        lamp.shape='RECTANGLE'
        lamp.size=w
        lamp.size_y=h
        lamp.energy=energy
        lamp.color=tint
        place(name,lamp,p)
    scene.render.engine='CYCLES'
    scene.cycles.samples=64
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=6
    scene.cycles.transparent_max_bounces=12
    scene.render.resolution_x=1920
    scene.render.resolution_y=1200
    scene.render.resolution_percentage=100
    scene.render.filepath='//'+key+'.png'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=None
    for ob in stage.objects:ob.hide_set(True)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.overlay.show_overlays=False
            space.shading.color_type='MATERIAL'
            space.region_3d.view_rotation=scene.camera.rotation_euler.to_quaternion()
            space.region_3d.view_location=(0,0,.83)
            space.region_3d.view_distance=5.1
    dest=OUT/(key+'-studio.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(dest),compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(dest),load_ui=False,use_scripts=False)
    scene=bpy.context.scene
    assert len([i for i in bpy.data.images if i.packed_file])==5
    assert sum(bool(o.get('wheel')) for o in bpy.context.view_layer.objects)==4
    if preview or '--render' in sys.argv:
        if preview:
            scene.cycles.samples=8
            scene.render.resolution_percentage=50
        scene.render.filepath=str(OUT/(key+'-cycles.png'))
        bpy.ops.render.render(write_still=True)

for car in (['jimny-jb74'] if '--jimny' in sys.argv else ['pajero-h58a'] if '--pajero' in sys.argv else ['jimny-jb74','pajero-h58a']):
    studio(car,'--preview' in sys.argv)
