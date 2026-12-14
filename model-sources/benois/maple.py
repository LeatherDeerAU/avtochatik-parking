"""Blender 5.3. Reproducible, vertex-coloured urban tree, units in metres."""
import bpy, math, random, sys
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
rng=random.Random(3107)
U=rng.uniform
P=[]; F=[]; C=[]
def v(p,c):
    P.append(tuple(p)); C.append((*c,1)); return len(P)-1

def branch(a,b,r):
    n=(b-a).normalized()
    x=n.orthogonal().normalized()
    y=n.cross(x)
    ring=[x*math.cos(i*math.pi/3)+y*math.sin(i*math.pi/3) for i in range(6)]
    start=len(P)
    for pos,rad in [(a,r),(b,r*.61)]:
        for i,k in enumerate(ring):
            v(pos+rad*k,(.084,.052,.025))
    for i in range(6):
        j=(i+1)%6; F.append((start+i,start+j,start+6+j,start+6+i))

def tuft(p):
    for i in range(29):
        d=Vector([U(-1,1) for _ in range(3)]).normalized()
        a=p+d*U(.04,.77)
        x=d.orthogonal().normalized()*U(.13,.33)
        y=d.cross(x)*1.48
        glow=U(.48,1.05)*(.45+.56*(a.z/9)+.18*d.z)
        c=(glow*.84,glow*U(.68,.95),glow*.43)
        k=v(a+d*.1,c)
        for t in range(6):
            w=t*math.pi/3
            v(a+x*math.sin(w)+y*math.cos(w),c)
        for t in range(6):F.append((k,k+1+(t+1)%6,k+1+t))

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
mesh=bpy.data.meshes.new("Acer · crown and bark")
mesh.from_pydata(P,[],F)
mesh.update()
layer=mesh.color_attributes.new(name="Color",type="FLOAT_COLOR",domain="POINT")
for i,value in enumerate(C):layer.data[i].color=value
obj=bpy.data.objects.new("Acer",mesh)
bpy.context.collection.objects.link(obj)
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.save_as_mainfile(filepath=str(root/'outputs/after-rain/acer.blend'))
bpy.ops.export_scene.gltf(filepath=str(root/'outputs/after-rain/acer.glb'),export_format='GLB',export_vertex_color='ACTIVE',export_active_vertex_color_when_no_material=True,export_yup=True)
print(len(P),len(F))
