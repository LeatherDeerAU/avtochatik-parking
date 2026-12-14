"""Metric car-local mesh tools shared by the Blender builders."""
import bpy, bmesh, math
from math import cos, sin, tau
from mathutils import Vector as V

def B(v):return V((v[0],-v[2],v[1]))
def T(v):return V((v[0],v[2],-v[1]))
def material(name,color,metal=0,rough=.4,light=None):
    m=bpy.data.materials.new(name)
    if not m.use_nodes:m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    if light:
        p.inputs['Emission Color'].default_value=(*light,1)
        p.inputs['Emission Strength'].default_value=1
    return m
black=material('Panel gap',(.006,.007,.009),.05,.62)
trim=material('Satin graphite',(.028,.034,.042),.38,.29)
alloy=material('Diamond cut',(.77,.8,.86),.65,.21)
steel=material('Honed steel',(.26,.28,.3),.73,.36)
rubber=material('Tyre',(.015,.017,.021),.01,.71)
stitch=material('Sport stitching',(.51,.012,.008),.13,.37)
led=material('ZC LED',(.73,.82,.9),.22,.13,(.74,.9,1))
red=material('ZC stop',(.47,.004,.002),.25,.17,(1,.018,.006))
glass=material('Optical reflector',(.22,.32,.45),.91,.115)
cloth=material('Seat bolster',(.028,.031,.038),0,.87)
class Batch:
    def __init__(self,name):
        self.name=name
        self.v=[];self.f=[];self.idx=[];self.mats=[]
    def vertex(self,p):
        self.v.append(tuple(B(p)))
        return len(self.v)-1
    def face(self,ids,m):
        if m not in self.mats:self.mats.append(m)
        self.idx.append(self.mats.index(m))
        self.f.append(tuple(ids))
    def connect(self,a,b,m):
        for j in range(len(a)):
            i=j-1
            self.face([a[i],a[j],b[j],b[i]],m)
    def lathe(self,base,axis,profile,m,n=48,closed=True):
        axis=V(axis).normalized()
        u=axis.orthogonal().normalized()
        v=axis.cross(u)
        rings=[]
        for r,t in profile:
            assert r>0
            rings.append([self.vertex(V(base)+axis*t+r*(u*cos(i*tau/n)+v*sin(i*tau/n))) for i in range(n)])
        for k in range(len(rings)-1):self.connect(rings[k],rings[k+1],m)
        if closed:self.connect(rings[-1],rings[0],m)
        else:
            self.face(rings[0][::-1],m);self.face(rings[-1],m)
    def pipe(self,path,r,m,n=6):
        if not path:return
        pts=[V(path[0])]
        for p in path[1:]:
            if (V(p)-pts[-1]).length>1e-5:pts.append(V(p))
        if len(pts)<2:return
        for i,p in enumerate(pts):
            axis=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            if i==0:u=axis.orthogonal().normalized()
            else:u=(u-axis*u.dot(axis)).normalized()
            v=axis.cross(u)
            ring=[self.vertex(p+r*(u*cos(j*tau/n)+v*sin(j*tau/n))) for j in range(n)]
            if i:self.connect(prev,ring,m)
            else:self.face(ring[::-1],m)
            prev=ring
        self.face(prev,m)
    def finish(self,pos=(0,0,0)):
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.v,[],self.f)
        for mat in self.mats:mesh.materials.append(mat)
        for i,f in enumerate(mesh.polygons):
            f.material_index=self.idx[i]
            f.use_smooth=True
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.normal_update()
        for e in bm.edges:e.smooth=e.calc_face_angle(0)<.66
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj=bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.location=B(pos)
        return obj

def project(detail,tree,path,axis,r,mat,spacing=.012,offset=.0005):
    curve=[]
    for a,b in zip(path,path[1:]):
        a,b=V(a),V(b)
        n=max(1,math.ceil((a-b).length/spacing))
        for i in range(n):
            pos=a.lerp(b,i/n)
            hit=tree.ray_cast(pos,axis,.86)[0]
            if hit is None or (curve and (hit-curve[-1]).length>spacing*3):
                detail.pipe(curve,r,mat)
                curve=[]
            if hit is not None:curve.append(hit-V(axis)*offset)
    detail.pipe(curve,r,mat)
