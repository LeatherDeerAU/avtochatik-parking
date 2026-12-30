"""One locked photographic rig. --compare adds rear, two low views and four details."""
from pathlib import Path
import bpy, sys, json, math
import numpy as np
from mathutils import Vector
from hashlib import sha256
src=Path(sys.argv[1]).resolve()
dest=Path(sys.argv[2]).resolve()
quality=sys.argv[3] if len(sys.argv)>3 and not sys.argv[3].startswith('--') else 'final'
assert quality in ('preview','final')
if '--compare' in sys.argv:
    if '--previous-camera' in sys.argv:
        raise ValueError('Choose --compare or --previous-camera, not both')
    if (dest/'rig.json').exists():
        raise FileExistsError(f'Capture already exists in {dest}. Choose a new output directory.')
dest.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.open_mainfile(filepath=str(src),load_ui=False,use_scripts=False)
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
scene=bpy.context.scene
stage=bpy.data.collections['Studio · render only']
cam=scene.camera
cam.data.shift_y=0
scene.render.resolution_x=1920
scene.render.resolution_y=1280
scene.render.resolution_percentage=100 if quality=='final' else 56
scene.cycles.samples=48 if quality=='final' else 8
scene.cycles.use_adaptive_sampling=True
scene.cycles.adaptive_threshold=.026 if quality=='final' else .073
scene.cycles.use_denoising=True
scene.cycles.seed=27
scene.cycles.max_bounces=6
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.color_depth='8'
scene.render.use_persistent_data=True
scene.render.film_transparent=False
scene.view_settings.exposure=-.25
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
# A continuous 32-bit latitude/longitude light probe. Soft overhead panels,
# long window reflections, a dark horizon and a cool lower hemisphere.
backdrop=(.64,.701,.788,1)
def environment():
    W,H=1024,512
    a,b=np.meshgrid(np.linspace(-math.pi,math.pi,W,endpoint=False),np.linspace(-math.pi/2,math.pi/2,H))
    x,y,z=np.cos(a)*np.cos(b),np.sin(a)*np.cos(b),np.sin(b)
    l=.09+.36*np.maximum(z,0)+.16*np.maximum(-z,0)
    for az,el,w,h,v in [(.22,.31,.89,.053,2.4),(2.87,.32,.94,.037,2.7),(-1.28,.6,.35,.36,1.3),(-2.39,.18,.13,.61,1.8),(1.54,.34,.81,.19,1),(1.9,1.15,.85,.19,2.3)]:
        dx=np.arctan2(np.sin(a-az),np.cos(a-az))
        l+=v*np.exp(-((dx/w)**10+((b-el)/h)**8))
    image=bpy.data.images.new('Polar studio · linear HDR',width=W,height=H,float_buffer=True)
    pixels=np.stack((l*.94,l,l*1.088,np.ones_like(l)),axis=-1).astype('float32')
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    tree=scene.world.node_tree
    tex=tree.nodes.new('ShaderNodeTexEnvironment')
    tex.image=image
    tex.location=(-700,280)
    light=tree.nodes.get('Background')
    light.inputs['Strength'].default_value=.67
    tree.links.new(tex.outputs[0],light.inputs[0])
    # Keep the camera background smooth on the optical elevations. All
    # reflections and refractions continue to see the same studio.
    rays=tree.nodes.new('ShaderNodeLightPath')
    mix=tree.nodes.new('ShaderNodeMixShader')
    wall=tree.nodes.new('ShaderNodeBackground')
    wall.inputs[0].default_value=backdrop
    wall.inputs[1].default_value=1.0
    tree.links.new(rays.outputs['Is Camera Ray'],mix.inputs[0])
    tree.links.new(light.outputs[0],mix.inputs[1])
    tree.links.new(wall.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],tree.nodes.get('World Output').inputs[0])
    rays.location=(-100,440)
    wall.location=(-100,-160)
    mix.location=(210,120)
    tree.nodes.get('World Output').location=(490,100)
environment()
# A fixed five-light studio. Hide the light stands only in the editor.
for title,location,width,height,power,color in [
    ('Key',(4.8,-3.3,5.9),4.3,2.8,600,(1,.965,.923)),
    ('Roof',(0,1.4,6.1),5.2,2.5,455,(.93,.97,1)),
    ('Edge',(-4.75,.95,3.8),4.9,.61,505,(.84,.92,1)),
    ('Belt line',(4.4,2.7,2.3),5.1,.69,240,(1,.984,.96)),
    ('Optics',(-3.8,-3.5,1.96),3.7,1.2,190,(.94,.97,1))]:
    lamp=stage.objects[title]
    lamp.location=location
    lamp.rotation_euler=(Vector((0,0,.84))-lamp.location).to_track_quat('-Z','Y').to_euler()
    lamp.data.size=width
    lamp.data.size_y=height
    lamp.data.energy=power
    lamp.data.color=color
floor=stage.objects['Ground']
floor.location.z=-.00015
floor.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.31,.345,.391,1)
# A seamless studio sweep for the low camera. Only distant camera rays
# see the backdrop. Contact light and reflected rays still see real porcelain.
def sweep(tree):
    geometry=tree.nodes.new('ShaderNodeNewGeometry')
    length=tree.nodes.new('ShaderNodeVectorMath')
    length.operation='LENGTH'
    fade=tree.nodes.new('ShaderNodeMapRange')
    fade.interpolation_type='SMOOTHERSTEP'
    fade.inputs['From Min'].default_value=2.2
    fade.inputs['From Max'].default_value=9.0
    camera=tree.nodes.new('ShaderNodeLightPath')
    factor=tree.nodes.new('ShaderNodeMath')
    factor.operation='MULTIPLY'
    mix=tree.nodes.new('ShaderNodeMixShader')
    wall=tree.nodes.new('ShaderNodeEmission')
    wall.inputs[0].default_value=backdrop
    link=tree.links.new
    link(geometry.outputs['Position'],length.inputs[0])
    link(length.outputs['Value'],fade.inputs[0])
    link(fade.outputs[0],factor.inputs[0])
    link(camera.outputs['Is Camera Ray'],factor.inputs[1])
    link(factor.outputs[0],mix.inputs[0])
    link(tree.nodes['Principled BSDF'].outputs[0],mix.inputs[1])
    link(wall.outputs[0],mix.inputs[2])
    link(mix.outputs[0],tree.nodes['Material Output'].inputs[0])
    for n,x,y in [(geometry,-1220,570),(length,-1010,570),(fade,-804,610),(camera,-790,290),
                  (factor,-535,555),(wall,-197,-693),(mix,100,475),(tree.nodes['Material Output'],342,475)]:
        n.location=(x,y)
sweep(floor.data.materials[0].node_tree)
# Horizontal elevations are true orthographic views. No per-model framing.
views={'quarter':((6.26,-7.58,1.10),(0,-.04,.841),80),
       'side':((8,0,.865),(0,0,.865),4.27),
       'front':((0,-8,.86),(0,0,.86),3.19),
       'back':((0,8,.86),(0,0,.86),3.19),
       'top':((0,0,8),(0,0,0),4.27)}
elevations={'side','front','back','top'}
if '--compare' in sys.argv:
    views.update({
        'rear':((-6.18,7.53,1.26),(0,.08,.855),80),
        'low-front':((3.55,-4.47,.85),(0,-.17,.82),45),
        'low-rear':((-3.75,4.35,.85),(0,.12,.82),45),
        'nose':((1.87,-3.18,1.30),(.495,-1.462,.777),65),
        'post':((3.41,-1.62,1.54),(.727,-.62,1.072),51),
        'gate':((-1.63,3.98,1.245),(-.012,1.616,.808),53),
        'rubber':((2.145,-1.60,.55),(.8,-1.095,.395),40)})
if '--previous-camera' in sys.argv:
    if '--save' in sys.argv:
        raise ValueError('Use --save with the full set of views only')
    views={'quarter':((5.95,-6.32,2.94),(0,-.055,.79),65)}

def aim(name):
    loc,target,k=views[name]
    cam.location=loc
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    if name=='top':cam.rotation_euler=(0,0,math.pi/2)
    cam.data.type='ORTHO' if name in elevations else 'PERSP'
    if cam.data.type=='ORTHO':cam.data.ortho_scale=k
    else:cam.data.lens=k
    bpy.context.view_layer.update()
if '--save' in sys.argv:
    aim('quarter')
    for key in views:
        if key=='quarter':continue
        original=cam
        kind='orthographic' if key in elevations else 'perspective'
        cam=bpy.data.objects.new(key.title()+' · '+kind,original.data.copy())
        stage.objects.link(cam)
        aim(key)
        cam.hide_set(True)
        cam=original
    mini='pajero' in src.name.lower()
    scene.render.filepath='//H58A.png' if mini else '//JB74.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(dest.parent/('Pajero-Mini-H58A.blend' if mini else 'Jimny-Sierra-JB74.blend')),compress=True,relative_remap=False)
for label in views:
    aim(label)
    print(label,flush=True)
    scene.render.filepath=str(dest/(label+'.png'))
    bpy.ops.render.render(write_still=True)
# Compare the capture settings independently from the model being reviewed.
rig=dict(source=sha256(src.read_bytes()).hexdigest(),views=views,quality=quality,
         orthographic=sorted(elevations.intersection(views)),
         sensor=[cam.data.sensor_width,cam.data.sensor_height,cam.data.sensor_fit],
         color=[scene.view_settings.view_transform,scene.view_settings.look,scene.view_settings.exposure],
         lights=sorted([o.name,list(o.location),o.data.energy,list(o.data.color),o.data.size,o.data.size_y]
                       for o in stage.objects if o.type=='LIGHT'),
         probe=sha256(np.array(bpy.data.images['Polar studio · linear HDR'].pixels,dtype='float32').tobytes()).hexdigest())
(dest/'rig.json').write_text(json.dumps(rig,indent=2)+'\n',encoding='utf-8')
