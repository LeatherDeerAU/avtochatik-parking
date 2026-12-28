"""Reproducible neutral, reflective, striped and topology inspections of the assembled vehicle."""
import sys
from pathlib import Path
import bpy
from mathutils import Vector

src = Path(sys.argv[1]).resolve()
dest = Path(sys.argv[2]).resolve()
dest.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.open_mainfile(filepath=str(src),load_ui=False,use_scripts=False)
sc=bpy.context.scene
stage=bpy.data.collections['Studio · render only']
cam=sc.camera
stage.objects['Ground'].hide_render=True
sc.render.resolution_percentage=100
sc.render.resolution_x=1440 if '--large' in sys.argv else 960
sc.render.resolution_y=sc.render.resolution_x*2//3
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGB'
sc.cycles.samples=16 if '--large' in sys.argv else 5
sc.cycles.max_bounces=3
sc.render.use_persistent_data=True
sc.view_settings.exposure=-.25
sc.render.film_transparent=False
tree=sc.world.node_tree
nodes=tree.nodes
link=tree.links.new
# Use a constant background for camera rays. Chrome receives broad light and
# dark panels across the environment, plus the studio softboxes.
env=nodes.new('ShaderNodeTexCoord')
split=nodes.new('ShaderNodeSeparateXYZ')
link(env.outputs['Generated'],split.inputs[0])
ramp=nodes.new('ShaderNodeValToRGB')
r=ramp.color_ramp
r.interpolation='EASE'
for pos,l in [(.02,.08),(.20,1),(.29,.05),(.48,.04),(.56,2),(.63,.08),(.75,1.4),(.89,.15),(.97,1)]:
    el=r.elements.new(pos)
    el.color=(l*.93,l,l*1.1,1)
mapto=nodes.new('ShaderNodeMath')
mapto.operation='MULTIPLY_ADD'
mapto.inputs[1].default_value=.5
mapto.inputs[2].default_value=.5
link(split.outputs[2],mapto.inputs[0])
link(mapto.outputs[0],ramp.inputs[0])
bg=nodes.get('Background')
link(ramp.outputs[0],bg.inputs[0])
bg.inputs[1].default_value=.77
camera=nodes.new('ShaderNodeLightPath')
mix=nodes.new('ShaderNodeMixShader')
flat=nodes.new('ShaderNodeBackground')
flat.inputs[0].default_value=(.51,.56,.63,1)
link(camera.outputs['Is Camera Ray'],mix.inputs[0])
link(bg.outputs[0],mix.inputs[1])
link(flat.outputs[0],mix.inputs[2])
link(mix.outputs[0],nodes.get('World Output').inputs[0])
cam.data.type='PERSP'
cam.data.lens=72
cam.data.shift_y=0
cam.data.shift_x=0
for mode in ('Clay','Chrome','Zebra','Wireframe'):
    mat=bpy.data.materials.new(mode)
    mat.use_nodes=True
    tn=mat.node_tree
    add=lambda n:tn.nodes.new('ShaderNode'+n)
    wire=tn.links.new
    shader=tn.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value=(.24,.26,.28,1)
    shader.inputs['Roughness'].default_value=.61
    if mode=='Chrome':
        shader.inputs['Metallic'].default_value=1
        shader.inputs['Roughness'].default_value=.06
        shader.inputs['Base Color'].default_value=(.82,.86,.89,1)
    if mode in ('Wireframe','Zebra'):
        ink=add('Emission')
        colors=add('MixRGB')
        colors.inputs[1].default_value=(.012,.018,.02,1)
        colors.inputs[2].default_value=(1.75,1.88,2,1)
        wire(colors.outputs[0],ink.inputs[0])
        wire(ink.outputs[0],tn.nodes['Material Output'].inputs[0])
        if mode=='Zebra':
            tex=add('TexCoord')
            vec=add('VectorMath')
            vec.operation='DOT_PRODUCT'
            vec.inputs[1].default_value=(15,12,39)
            wire(tex.outputs['Reflection'],vec.inputs[0])
            wave=add('Math')
            wave.operation='SINE'
            wire(vec.outputs['Value'],wave.inputs[0])
            step=add('Math')
            step.operation='GREATER_THAN'
            step.inputs[1].default_value=0.
            wire(wave.outputs[0],step.inputs[0])
            wire(step.outputs[0],colors.inputs[0])
        else:
            edge=add('Wireframe')
            edge.use_pixel_size=True
            edge.inputs[0].default_value=.56
            wire(edge.outputs[0],colors.inputs[0])
    sc.cycles.use_denoising=mode in ('Clay','Chrome')
    sc.view_layers[0].material_override=mat
    for where,loc in [('front',(6.63,-5.62,2.52)),('rear',(-6.48,5.86,2.26))]:
        cam.location=loc
        cam.rotation_euler=(Vector((0,.04,.845))-cam.location).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=str(dest/(mode+'-'+where+'.png'))
        bpy.ops.render.render(write_still=True)
