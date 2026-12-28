"""Native metre-scale quad cages for JB74 and H58A. Run via jimny.py / pajero.py.
Design space is the game's (+X left, +Y up, +Z forward). The only conversion
to Blender coordinates is at mesh creation. No imported vehicle geometry.
"""
import bpy
import bmesh
from math import sin, cos, pi, tau, sqrt, atan2, hypot, radians, floor, copysign
from pathlib import Path
from functools import lru_cache
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
import sys
import os

OUT = Path('outputs/coachwork').resolve()
OUT.mkdir(exist_ok=True, parents=True)
UP=(0,1,0)
SIDES=(-1,1)

def seq(a,b,n):
    return [a+(b-a)*i/n for i in range(n+1)]

def blend(a,b,t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))

def xyz(p):
    x,y,z=p
    return (x,-z,y)

def linear(h):
    def f(t):
        v=int(t,16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return tuple(f(h[i:i+2]) for i in (0,2,4))

def finish(name,hex,r=.35,m=0,alpha=1,role=None,coat=0):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF').inputs
    col=(*linear(hex),1)
    mat.diffuse_color=col
    bs['Base Color'].default_value=col
    bs['Roughness'].default_value=r
    bs['Metallic'].default_value=m
    if coat:
        bs['Coat Weight'].default_value=coat
        bs['Coat Roughness'].default_value=.05 if J else .092
    if role:
        mat['lightRole']=role
        bs['Emission Color'].default_value=col
        bs['Emission Strength'].default_value=.15
    if alpha<1:
        mat.surface_render_method='BLENDED'
        bs['Alpha'].default_value=alpha
        if J and name in ('Solar glass','Privacy glass'):
            bs['Specular IOR Level'].default_value=.105
            bs['Metallic'].default_value=.008
            bs['Coat Weight'].default_value=.042
        mat.use_backface_culling=True
    return mat

def palette():
    global enamel,clad,bumper,seal,void,grille,glass,privacy,roof,steel,satin,chrome,rim,tyre,leather,cloth,scarlet,amber,led,stop,lens,red,mirror,shell
    enamel=finish('Color_F03','858d90',.235,.19,coat=1) if J else finish('H58A White Pearl','f5f4ed',.26,.42,coat=.97)
    bumper=finish('Grained polymer','24272a' if J else '2c3035',.72 if J else .59,.05 if J else .035)
    clad=bumper if J else finish('H58A pearl cladding','d9dadd',.33,.27,coat=.7)
    roof=finish('Obsidian roof','858d90',.235,.19,coat=1) if J else enamel
    seal=finish('EPDM','15181d',.54)
    void=finish('Cavities','080a0d',.9)
    grille=finish('Radiator','383e43',.49,.4)
    glass=finish('Solar glass','182d3e' if J else '2d4352',.05 if J else .085,.2,.465 if J else .39,coat=.82 if J else .72)
    privacy=finish('Privacy glass','192832',.05 if J else .115,.15,.815 if J else .66,coat=.85 if J else .68)
    lens=finish('Optical polycarbonate','c0d8ef',.058,.28,.16,coat=1)
    red=finish('Ruby cover','cb0312' if J else 'e40c18',.07 if J else .098,.25,.64 if J else .46,coat=1)
    satin=finish('Turned alloy','b8c0c6',.27,.63)
    chrome=finish('Mirror chrome','edf2fa',.135,.86)
    steel=finish('Forged steel','606973',.39,.53)
    rim=finish('Rims','868989' if J else 'bfc3c8',.24,.63,coat=.52)
    tyre=finish('Tyre','16191b' if J else '1b1e22',.85 if J else .78)
    leather=finish('Interior graphite','292e35',.59)
    cloth=finish('Interior herringbone','535c64' if J else '636267',.86)
    scarlet=finish('Brake enamel','be3921',.33,.31)
    amber=finish('Amber optic','ff6803' if J else 'ff8413',.21,.23,coat=.6)
    led=finish('Projector core','e6f4ff',.17,.23,role='headlight')
    stop=finish('Tail LED','ef121d',.18,.26,role='brake')
    mirror=finish('Silvered glass','a6bac8',.074,.89)
    shell=finish('Headlining','888783',.84)

def mesh_object(name,verts,faces,mats,ids=None,origin=(0,0,0),orient=True):
    geo=bpy.data.meshes.new(name)
    o=Vector(origin)
    geo.from_pydata([xyz(Vector(p)-o) for p in verts],[],faces)
    for m in mats:geo.materials.append(m)
    if ids is not None:geo.polygons.foreach_set('material_index',ids)
    geo.update()
    bm=bmesh.new()
    bm.from_mesh(geo)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000002)
    bmesh.ops.dissolve_degenerate(bm,edges=bm.edges[:],dist=.000001)
    if orient:bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.normal_update()
    for f in bm.faces:f.smooth=True
    for e in bm.edges:
        if e.is_manifold and e.calc_face_angle(0)>radians(49):e.smooth=False
    bm.to_mesh(geo)
    bm.free()
    geo.update()
    obj=bpy.data.objects.new(name,geo)
    bpy.context.collection.objects.link(obj)
    obj.location=xyz(origin)
    return obj

def modifier(ob,kind,**props):
    m=ob.modifiers.new(kind,kind)
    for k,v in props.items():setattr(m,k,v)
    return m

def bake(obj):
    dg=bpy.context.evaluated_depsgraph_get()
    old=obj.data
    obj.data=bpy.data.meshes.new_from_object(obj.evaluated_get(dg),depsgraph=dg)
    obj.modifiers.clear()
    if not old.users:bpy.data.meshes.remove(old)
    return obj

def grid(rows,wrap=False):
    n=len(rows[0])
    assert all(len(r)==n for r in rows)
    return [p for r in rows for p in r],[(a+i,a+(i+1)%n,a+n+(i+1)%n,a+n+i)
        for a in range(0,n*(len(rows)-1),n) for i in range(n if wrap else n-1)]

def patch(name,mat,rows,normal,*,wrap=False,thickness=.009,lip=.0016,project=True,sub=0,extensions=()):
    verts,faces=grid(rows,wrap)
    a,b,c,_=faces[len(faces)//2]
    if (Vector(verts[b])-Vector(verts[a])).cross(Vector(verts[c])-Vector(verts[b])).dot(Vector(normal))<0:
        faces=[tuple(reversed(f)) for f in faces]
    if J and name=='Continuous wing':
        # The middle quad can land on the nearly tangent edge of the
        # opening. Use the signed area of the full skin for solidification.
        area=sum((Vector(verts[b])-Vector(verts[a])).cross(Vector(verts[c])-Vector(verts[a])).dot(Vector(normal))
                 for a,b,c,_ in faces)
        if area<0:faces=[tuple(reversed(f)) for f in faces]
    # Weld adjacent regions before generating the folded panel border.
    # Shared control points must not receive their own rim and bevel.
    for region,direction in extensions:
        points,quads=grid(region)
        a,b,c,_=quads[len(quads)//2]
        n=(Vector(points[b])-Vector(points[a])).cross(Vector(points[c])-Vector(points[a]))
        if n.dot(Vector(direction))<0:quads=[tuple(reversed(f)) for f in quads]
        start=len(verts)
        faces.extend(tuple(start+i for i in f) for f in quads)
        verts.extend(points)
    obj=mesh_object(name,verts,faces,[mat],orient=False)
    if sub:modifier(obj,'SUBSURF',subdivision_type='CATMULL_CLARK',levels=sub,render_levels=sub)
    if project:modifier(obj,'SHRINKWRAP',target=master,wrap_method='NEAREST_SURFACEPOINT',offset=0)
    if thickness:modifier(obj,'SOLIDIFY',thickness=thickness,offset=-1,use_rim_only=True)
    if lip:
        modifier(obj,'BEVEL',width=lip,segments=2,limit_method='ANGLE',angle_limit=radians(55),harden_normals=True)
        modifier(obj,'WEIGHTED_NORMAL',keep_sharp=True,weight=30,mode='FACE_AREA_WITH_ANGLE')
    if J and project and mat==enamel:
        # Keep the specular flow of the uncut SubD skin across panel breaks.
        # Only the outer contact surface inherits normals. Rolled edges and
        # inner returns keep their own normals from the bevel stack.
        modifier(obj,'DATA_TRANSFER',object=master,use_loop_data=True,
                 data_types_loops={'CUSTOM_NORMAL'},loop_mapping='POLYINTERP_NEAREST',
                 use_max_distance=True,max_distance=.00015)
    return bake(obj)

class Parts:
    """One local basis for all the finishes in a rotating or fixed assembly."""
    def __init__(self):
        self.verts=[];self.faces=[];self.ids=[];self.mats=[]
    def add(self,m,v,f):
        if m not in self.mats:self.mats.append(m)
        self.ids.extend([self.mats.index(m)]*len(f))
        n=len(self.verts)
        self.verts.extend(v)
        self.faces.extend([tuple(n+i for i in face) for face in f])
    def surface(self,m,rows,loop=False,closed=False):
        v,f=grid(rows,loop)
        if closed:
            n=len(rows[0])
            f.extend([tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))])
        self.add(m,v,f)
    def finish(self,name,origin=(0,0,0)):
        return mesh_object(name,self.verts,self.faces,self.mats,self.ids,origin)
    def spin(self,mat,point,axis,section,n=32,cap=False):
        d=Vector(axis).normalized()
        a=d.orthogonal().normalized()
        b=d.cross(a)
        rays=[a*cos(t)+b*sin(t) for t in (tau*i/n for i in range(n))]
        self.surface(mat,[[Vector(point)+d*z+q*r for q in rays] for r,z in section],True,cap)
    def bar(self,mat,p,q,r,n=8,r2=None):
        d=Vector(q)-Vector(p)
        if d.length>.000001:self.spin(mat,p,d,[(r,0),(r2 or r,d.length)],n,True)
    def hoop(self,mat,p,d,r,t,n=32,k=6):
        self.spin(mat,p,d,[(r+t*cos(a),t*sin(a)) for a in seq(0,tau,k)],n)
    def mould(self,mat,path,r,k=6,loop=False):
        pts=list(map(Vector,path))
        rings=[]
        last=None
        for i,p in enumerate(pts):
            d=(pts[(i+1)%len(pts) if loop else min(i+1,len(pts)-1)]-pts[i-1 if loop or i else 0]).normalized()
            a=(d.orthogonal() if last is None else last-d*last.dot(d)).normalized()
            b=d.cross(a)
            rings.append([p+r*(a*cos(tau*j/k)+b*sin(tau*j/k)) for j in range(k)])
            last=a
        self.surface(mat,rings+[rings[0]] if loop else rings,True,not loop)

def rect(cx,cy,w,h,r,n=4):
    r=min(r,w*.4999,h*.4999)
    return [(cx+sx*(w/2-r)+r*cos(a),cy+sy*(h/2-r)+r*sin(a))
        for i,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
        for a in seq(i*pi/2,(i+1)*pi/2,n)]

def oval(x,y,w,h,n=32):
    return [(x+cos(tau*i/n)*w,y+sin(tau*i/n)*h) for i in range(n)]

def config(jimny):
    global J,key,stage,F,B,W,H,R,axles,s1,s2,belt,capY,archY,archW,trim,tail,glassY
    J=jimny
    key='jimny-jb74' if J else 'pajero-h58a'
    stage=int(os.getenv('COACH_PASS','3'))
    F,B,W,H,R=(1.631,-1.622,.73430,1.720,.345) if J else (1.592,-1.505,.707,1.635,.3305)
    axles=[(1.095,.6975),(-1.155,.7025)] if J else [(1.145,.635),(-1.135,.635)]
    s1,s2=(-.631,.563) if J else (-.46,.653)
    belt,capY,archY,archW=(1.070,1.033,.809,.431) if J else (1.008,.919,.783,.388)
    trim=.8225 if J else .7375
    tail=(0,.934,-1.7875) if J else (.15,.911,-1.603)
    glassY=1.558 if J else 1.475


# Each guide ring has 44 vertices, from the bonnet centreline around both
# flanks. Tight stations preserve the shoulder, scuttle and rolled roof edge.
# Trims use the tensor-product limit surface for their initial cage. The actual
# SubD result is the common Shrinkwrap target of all adjoining panels.
def build_master():
    global master,net
    A=capY;L=belt;D=glassY
    c=.689 if J else .685
    ftop=.352 if J else .281
    back=B+(.069 if J else .115)
    rows=[
        (.26,W-.065,F-.07,B+.05),(.39,W-.043,F-.04,B+.025),
        (.436,W-.014,F-.025,B+.015),(.484,W-.008,F-.02,B+.01),
        (.497,W+.001,F-.017,B+.009),(.519,W+.002,F-.016,B+.007),
        (.527,W-.005,F-.014,B+.006),(.56,W-.003,F-.012,B+.005),
        (.72,W+.002,F-.005,B), (A-.09,W+.002,F,B),
        (A-.046,W,F,B), (A-.018,W-.002,F-.001,B+.001),
        (A+.008,W-.007,F-.007,B+.002), (A+.030,W-.019,F-.041,B+.003),
        (L-.037,W-.023,F-.29,B+.005),(L-.019,W-.025,c+.175,B+.008),
        (L-.008,W-.026,c+.042,B+.012),(L+.009,W-.027,c,B+.015),
        (L+.047,W-.033,c-.026,B+.02),
        ((L+D)*.5,W-(.06 if J else .068),(c+ftop)*.5,(B+back)*.5),
        (D-.02,W-(.084 if J else .103),ftop+.015,back-.006),
        (D+.018,W-(.088 if J else .111),ftop-.004,back),
        (D+.052,W-(.093 if J else .123),ftop-.022,back+.012),
        (H-.078,W-(.096 if J else .129),ftop-.047,back+.034),
        (H-.039,W-(.128 if J else .174),ftop-.092,back+.084),
        (H-.016,W-.228,ftop-.195,back+.193),
        (H-.006,W-.36,ftop-.29,back+.32),(H,W-.42,ftop-.36,back+.4)]
    if J:
        # Sierra JC. Hub datum is 30 mm aft of the bumper midpoint.
        # The shoulder remains almost level across the door. The bonnet
        # and the windscreen rise independently of it on the centreline.
        rows[1:9]=[(.378,W-.043,F-.04,B+.025),(.431,W-.014,F-.025,B+.015),
                   (.47,W-.008,F-.02,B+.01),(.605,W+.002,F-.017,B+.009),
                   (.621,W+.004,F-.016,B+.007),(.633,W-.010,F-.014,B+.006),
                   (.65,W-.005,F-.012,B+.005),(.758,W+.002,F-.005,B)]
        rows[13:17]=[(A+.020,W-.019,F-.028,B+.003),
                     (L-.011,W-.023,F-.256,B+.005),
                     (L-.007,W-.025,c+.175,B+.008),
                     (L-.004,W-.026,c+.042,B+.012)]
        rows[18:26]=[(L+.050,W-.031,c-.067,B+.02),
                     (1.344,W-.053,.501,B+.039),
                     (D-.02,W-.076,ftop+.018,back-.006),
                     (D+.018,W-.081,ftop-.004,back),
                     (D+.045,W-.084,ftop-.009,back+.008),
                     (H-.092,W-.087,ftop-.022,back+.019),
                     (H-.059,W-.110,ftop-.061,back+.059),
                     (H-.029,W-.182,ftop-.115,back+.109)]
    net=[]
    for i,(y,w,f,b) in enumerate(rows):
        rad=(.085 if J else .126) if i<22 else (.105 if J else .138)
        bow=.038 if J else .063
        def end(z,d):
            # Paired crown and negative press lines on the bonnet.
            bump=(.55 if i==12 else 1 if 13<=i<=14 else .4 if i==15 else 0)*(.022 if J else .029)
            if J and d==1:
                k={12:.23,13:.83,14:1,15:.88,16:.28}.get(i,0)
                rise={12:0,13:.007,14:.024,15:.059,16:.064,17:.061,18:.037,19:.012,20:.007}.get(i,0)
                return [(w*u,y+k*h+rise*(1-u**14),z-bow*b) for u,h,b in [
                    (0,.013,0),(.35,.011,.035),(.567,.006,.12),(.63,.004,.19),
                    (.69,.026,.25),(.78,.029,.37),(.926,.009,.82),
                    (.99,.001,1.42),(.996,0,3.04)]]
            return [(0,y+bump,z),(w*.30,y+bump,z-d*bow*.07),
                    (w*.54,y+bump,z-d*bow*.23),(w*.61,y+bump,z-d*bow*.32),
                    (w*.654,y,z-d*bow*.41),(w*.75,y,z-d*bow*.58),
                    (w-rad*.56,y,z-d*bow*.82),(w-.007,y,z-d*(bow+rad*.18)),
                    (w-.003,y,z-d*(bow+rad*.88))]
        a=end(f,1)
        b0=end(b,-1)
        side=[(w+.004*(1-(t*2-1)**2),y,(f-.15)*(1-t)+(b+.15)*t) for t in seq(0,1,6)[1:-1]]
        r=a+side+b0[::-1]
        net.append(r+[(-x,y,z) for x,y,z in r[-2:0:-1]])
    v,faces=grid(net,True)
    master=mesh_object(key+' · construction surface',v,faces,[enamel])
    modifier(master,'SUBSURF',subdivision_type='CATMULL_CLARK',levels=3,render_levels=3)
    master.hide_render=True
    master.display_type='WIRE'
    master.hide_select=True
    at.cache_clear(); u_for.cache_clear()

def basis(t):
    x=t-floor(t)
    return ((1-x)**3/6,(4-6*x*x+3*x**3)/6,(1+3*x+3*x*x-3*x**3)/6,x**3/6)

@lru_cache(None)
def at(u,v):
    x=y=z=0
    for j,g in enumerate(basis(v)):
        row=net[int(v)+j-1]
        for i,k in enumerate(basis(u)):
            p=row[(floor(u)+i-1)%len(row)]
            w=k*g
            x+=w*p[0];y+=w*p[1];z+=w*p[2]
    return (x,y,z)

@lru_cache(None)
def u_for(z,v):
    lo,hi=5.4,16.6
    for _ in range(17):
        m=(lo+hi)*.5
        if at(m,v)[2]>z:lo=m
        else:hi=m
    return (lo+hi)*.5

def side(s,z,v,offset=0):
    x,y,_=at(u_for(z,v),v)
    return s*(x+offset),y,z

def vr(h):
    a,b=1,23
    for _ in range(16):
        t=(a+b)/2
        if at(11,t)[1]<h:a=t
        else:b=t
    return (a+b)/2

def rows_between(a,b,step=1):
    return seq(a,b,max(1,round(abs(b-a)/step)))

def shell_panels():
    # Keep inner mirrors, rebate returns, and reveal shadows separate from
    # exterior paint. Gaps are measured along the continuous guide, in metres.
    v0=vr(.423 if J else .403)
    top=vr(capY)
    beltV=16.95
    for s in SIDES:
        left,right=axles[1][0],axles[0][0]
        def shut(v):
            return min(s2,at(7.65,v)[2]-.008)
        def flank(s,z1,z2,v,n):
            return [side(s,z,v) for z in seq(z1,z2,n)]
        def gap(z,s,vs):
            if stage<2:return
            fixed.surface(void,[[side(s,(shut(v) if z==s2 else z)+dz,v,-.0035) for dz in (-.009,.009)] for v in vs])
        for z in [s1,s2]:
            gap(z,s,rows_between(v0,beltV,.5))
        vs=sorted(set([v0,2.4,3,4,5,6,7,7.5,8,8.5,9,10,11,top,12.5,13,14,14.5,15,15.4,15.8,16.3,beltV]))
        if stage<3:patch('Door outer skin',enamel,[flank(s,s1+.002,shut(v)-.002,v,12) for v in vs],(s,0,0))
        else:
            centre=s1+(.190 if J else .144)
            handle=capY-.094
            offsets=(-.06,-.044,-.029,0,.029,.044,.06)
            inset=sorted(set(vs+[vr(handle+t) for t in offsets+((-.015,.015) if J else ())]))
            columns=(-.119,-.09,-.072,-.05,0,.05,.072,.09,.119)
            if J:columns=sorted(columns+(-.025,.025))
            def outer(v):
                return [side(s,z,v) for z in [s1+.002]+[centre+t for t in columns]+seq(-.11,shut(v)-.002,7)]
            panel=patch('Pressed door skin',enamel,[outer(v) for v in inset],(s,0,0))
            mesh=panel.data
            if J:normals=[c.vector.copy() for c in mesh.corner_normals]
            for vertex in mesh.vertices:
                x,z,y=vertex.co
                a=((z+centre)/.102)**2+((y-handle)/.058)**2
                if a<1:vertex.co.x-=s*(.015 if J else .021)*(1-a)**2
            mesh.update()
            if J:
                # The hand recess is pressed into the door after shrinkwrap.
                # Apply the derivative of the same relief to the guide normals.
                for corner,n in zip(mesh.loops,normals):
                    x,z,y=mesh.vertices[corner.vertex_index].co
                    r2=((z+centre)/.102)**2+((y-handle)/.058)**2
                    if r2>=1:continue
                    grad=4*.015*s*n.x*(1-r2)
                    n.y-=grad*(z+centre)/.102**2
                    n.z-=grad*(y-handle)/.058**2
                    n.normalize()
                mesh.normals_split_custom_set(normals)
        for front,(z,tr) in enumerate(axles):
            d=1 if z>0 else -1
            near=s2+.002 if d>0 else s1-.002
            boundary=7.65 if d>0 else 14.35
            def span(v):
                q=u_for(near,v)
                # Front edge of the opening runs into the cowl.
                return [at(s*u,v) for u in seq(q,boundary,13)]
            # Retopologise the fender around the actual arch curve. Quads
            # continue unbroken from the shut line to the lamp return.
            power=.59 if J else .87
            cy=R+.03
            def signed(t):
                return copysign(abs(t)**power,t)
            end=at(boundary,top)[2]
            lower=[(near,at(11,v)[1]) for v in vs if v<=top]
            lower += [(u,capY) for u in seq(near,end,16)[1:]]
            inner=[]
            if J:
                # The last column follows the cheek all the way down to the
                # bumper. Terminating it at the hood corner leaves a wedge
                # of daylight behind a steeply raked arch.
                angles=seq(0,.255,len(lower)-17)+seq(.255,.683,16)[1:]
                return_v=rows_between(top,vr(.588 if d<0 else .638),.5)
                for v in return_v[1:]:
                    x,y,zz=at(boundary,v)
                    lower.append((zz,y))
                angles+=seq(.683,.903 if d<0 else .825,len(lower)-len(angles)+1)[1:]
            else:angles=seq(0,.255,len(lower)-17)+seq(.255,.79,16)[1:]
            for t in (a*pi for a in angles):
                if J:
                    a,h=arch_section(t/pi,.025)
                    inner.append((z+d*a,h))
                else:inner.append((z-d*(archW+.025)*signed(cos(t)),cy+(archY+.026-cy)*signed(sin(t))))
            def bridge(t):
                points=[]
                for i,(a,b) in enumerate(zip(inner,lower)):
                    u,y=blend(a,b,t)
                    v=vr(max(.434 if J else .399,y))
                    if J and i>=len(vs)+8 and d*(u-at(boundary,v)[2])>0:
                        u=at(boundary,v)[2]
                    points.append(side(s,u,v))
                return points
            skin=[bridge(t) for t in seq(0,1,6)]
            extensions=[]
            if J and d<0:
                # The rear quarter runs from the door shut to the tailgate.
                # Carry the side grid over the arch and around the rear
                # corner in one stamping, leaving only the real door gap.
                upper=[v for v in vs if v>=top]
                shoulder=[]
                for v in upper:
                    edge=at(s*boundary,v)
                    shoulder.append([side(s,u,v) for u in seq(near,edge[2],16)[:-1]]+[edge])
                turn=[[at(s*u,v) for u in seq(boundary,22-5.70,12)]
                      for v in [vr(.56)]+return_v[::-1]+upper[1:]]
                first=len(lower)-len(return_v)-16
                skin[-1][first:]=shoulder[0]+[at(s*boundary,v) for v in return_v[1:]]
                extensions=[(shoulder,(s,0,0)),(turn,(s,0,-1))]
            patch('Continuous wing',enamel,skin,(s,0,0),extensions=extensions)
            if d<0 and not J:
                patch('Rear shoulder',enamel,[span(v) for v in vs if v>=top],(s,0,0))
            if d>0:
                def front_edge(v):
                    q=u_for(shut(v)+.002,v)
                    return [at(s*u,v) for u in seq(q,7.65,5)]
                patch('Hood side return',enamel,[front_edge(v) for v in [top+.09,12.5,13,14,14.5,15,15.4,15.8]],(s,0,0))
                patch('Scuttle cheek',enamel,[front_edge(v) for v in [15.8,16.3,beltV]],(s,0,0))

        cabin_side(s,beltV)
    # Back door, clamshell and windscreen surround, continued over the header.
    for sign in SIDES:
        q,cut=22,5.68
        vv=[vr(.56 if J else .636),8,8.5,9,10,11,top,12.5,13,14,15,16,beltV]
        vv=sorted(set(vv+[vr(archY+.014),vr(archY-.05)]))
        if not J:
            def rear_bound(v):
                amount=max(0,min(1,(archY+.014-at(11,v)[1])/.164))
                return 7.65-amount*1.48
            patch('Tail return',enamel,[[at(q+sign*u,v) for u in seq(cut+.02,rear_bound(v),8)]
                                        for v in vv],(sign,0,-1))
        if stage>=2:
            fixed.surface(void,[[(x,y,z+.004) for x,y,z in [at(q+sign*u,v) for u in (cut-.09,cut+.09)]] for v in vv])
    for d in SIDES:
        q=0 if d>0 else 22
        if d<0:
            patch('Side hinged rear door',enamel,[[at(q+u,v) for u in seq(-5.66,5.66,22)]
                for v in [vr(.56 if J else .636),8,8.5,9,10,11,top,12.5,13,14,15,16,beltV]],(0,0,-1))
        else:
            for name,vv in [('Bonnet',[top+.09,12.5,13,13.5,14,14.4,14.8,15,15.35,15.8]),('Scuttle',[15.832,16.35,beltV])]:
                patch(name,enamel,[[at(u,v) for u in seq(-7.65,7.65,40)] for v in vv],UP)
        cabin_end(d,beltV)
    vv=[21.98,22.5,23,23.5,24,24.5,25]
    patch('Rolled roof',roof,[[at(i*.5,v) for i in range(88)] for v in vv],UP,wrap=True,lip=.0012)
    edge=[at(i*.5,25) for i in range(88)]
    def crown(x,z):
        return H-.007-.033*x*x-.008*(z+.515)**2
    rings=[edge]
    for t in (.93,.82,.67,.48,.27,.11,0):
        points=[]
        for x,y,z in edge:
            x*=t;z=(z+.515)*t-.515
            points.append((x,y+(crown(x,z)-y)*min(1,(1-t)*5.5),z))
        rings.append(points)
    fixed.surface(roof,rings,True)
    if stage>=2:
        for i in SIDES:
            if not J:fixed.mould(roof,[at(i*u,22.9) for u in seq(6.6,15.4,26)],.013,8)
        if J:
            gutter=Parts()
            line=[at(u,22.38) for u in seq(0,44,88)[:-1]]
            def lip(p,dr,dh):
                x,y,z=p
                return x+dr*x/.645,y+dh,z+dr*(z+.515)/1.07
            gutter.surface(roof,[[lip(p,dr,dh) for p in line] for dr,dh in
                [(-.011,-.006),(.012,-.011),(.021,-.007),(.021,.014),(.016,.014),(.014,.004),(-.011,.003)]],True)
            gutter.finish('Roof · continuous drip channel')
        for x in ((-.413,-.138,.138,.413) if J else (-.365,-.183,0,.183,.365)):
            zs=seq(-1.37 if J else -1.11,.093 if J else -.04,16)
            def bead(z,k):
                taper=min(1.,(z-zs[0])*15+.025,(zs[-1]-z)*15+.025)
                xx=x+k*.029*taper
                return xx,crown(xx,z)-.003+taper*(.01064 if J else .010)*(1-k*k),z
            fixed.surface(roof,[[bead(z,k) for k in seq(-1,1,6)] for z in zs])


def rounded_loop(lo,hi,bot,top,rx,ry,nx=10,ny=8,n=4):
    path=[]
    for i,(dx,dy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        x=hi-rx if dx>0 else lo+rx
        y=top-ry if dy>0 else bot+ry
        for a in seq(i*pi/2,(i+1)*pi/2,n):
            path.append((x+rx*cos(a),y+ry*sin(a)))
        steps=nx if i%2==0 else ny
        end=path[-1]
        for j in range(1,steps):
            path.append((end[0]-(hi-lo-2*rx)*dx*j/steps if i%2==0 else end[0],
                         end[1]-(top-bot-2*ry)*dy*j/steps if i%2==1 else end[1]))
    return path

def aperture(name,p,n,dx,dy,shade,asym=0):
    # Parameterise the frit, rebated flange and glass from the SAME outline.
    # Remap long natural edges to avoid tangential shading strips at corners.
    def line(t):
        k=max(.0006,t)
        # Taller glass uses a thinner header than the lower sealing flange.
        header=(.082 if name=='Door sash' else .073 if name=='Quarter light frame' else .042) if J else dy
        return rounded_loop((dx+asym)*t,1-dx*t,dy*t,1-header*t,k*(.052 if J else .062),k*(.082 if J else .121),nx={'Door sash':17,'Tailgate frame':24}.get(name,10) if J else 10)
    outside=line(0)
    inner=line(1)
    def ring(path,dist=0):
        return [tuple(Vector(p(x,y))+Vector(n)*dist) for x,y in path]
    rows=[ring([blend(a,b,t) for a,b in zip(outside,inner)]) for t in (0,.5,1)]
    patch(name,enamel,rows,n,wrap=True,lip=.0015,thickness=.015)
    if stage>=2:
        fixed.surface(seal,[ring(inner,-.014),ring(inner,.001),ring(line(1.13),.003),ring(line(1.21),-.004)],True)
        fixed.surface(void,[ring(line(1.16),-.004),ring(line(1.43),-.005)],True)
    perimeter=line(1.36 if stage>=2 else 1)
    if J:
        # Rounded perimeter, four equal-index corner splits. A ruled grid
        # removes the centre fan and its pinched reflection in the glass.
        e=ring(perimeter,-.0065)
        nx=len(e)//2-12
        def node(i):return Vector(e[(2+i)%len(e)])
        def surface(i,j):
            u,v=i/nx,j/12
            top=blend(node(0),node(nx),u)
            bottom=blend(node(-12),node(nx+12),u)
            row=Vector(blend(node(i),node(-12-i),v))
            col=Vector(blend(node(-j),node(nx+j),u))
            x,y,z=row+col-Vector(blend(top,bottom,v))
            h=y-1.11
            if n[0]:
                return (n[0]*(.698-.075*h-.066*h*h-.0028*z*z),y,z)
            if n[2]>0:
                return x,y,.608-.674*(y-1.185)-.071*x*x
            return x,y,-1.59+.109*(y-1.156)+.078*x*x
        fixed.surface(shade,[[surface(i,j) for i in range(nx+1)] for j in range(13)])
        return
    centre=(.50+asym*.5,.5)
    layers=[]
    for t in (1,.82,.59,.30,.05,0):
        layers.append(ring([blend(centre,v,t) for v in perimeter],-.0065+.006*(1-t*t)))
    fixed.surface(shade,layers,True)

def cabin_side(s,base):
    def locate(front,t,k):
        if J:
            # Raise the belt across the door, then dip towards the mirror.
            u=min(1,max(0,(t-.566)/.134)) if front else 0
            k+=min(1,k/.07)*(1-k)*(.008-.072*(u*u*(3-2*u)))
        v=vr(at(11,base)[1]+(at(11,21.95)[1]-at(11,base)[1])*k)
        left=at(14.35,v)[2]
        right=at(7.65,v)[2]
        a,b=(s1+.002,right) if front else (left,s1-.002)
        return side(s,a+(b-a)*t,v)
    for front in (True,False):
        aperture('Door sash' if front else 'Quarter light frame',
            lambda t,k:locate(front,t,k),(s,0,0),(.049 if J else .043) if front else (.051 if J else .073),.062 if J else .063,
            glass if front else privacy,.010 if front else .014)
    if stage>=2:
        fixed.surface(void,[[side(s,s1+d,v,-.003) for d in (-.009,.009)] for v in seq(base,22,12)])

def cabin_end(d,base):
    q=0 if d>0 else 22
    def locate(t,k):
        return at(q+(t-.5)*15.3,vr(at(11,base)[1]+(at(11,21.95)[1]-at(11,base)[1])*k))
    aperture('Windshield frame' if d>0 else 'Tailgate frame',locate,(0,0,d),
        (.063 if J else .084) if d>0 else (.114 if J else .127),(.097 if J else .066) if d>0 else (.104 if J else .093),glass if d>0 else privacy)

def arch_section(t,dr):
    # Dimensioned trapezium with fillets at the upper and lower folds.
    u=2*min(t,1-t)
    pts=[(0,archW+dr*.48,.351),(.073,.419+dr*.58,.423),(.17,.398+dr*.58,.526),
        (.22,.374+dr*.62,.594),(.374,.315+dr*.74,.715+dr*.57),
        (.419,.282+dr*.74,.758+dr*.78),(.461,.246+dr*.68,.786+dr*.94),
        (.506,.207+dr*.52,archY-.007+dr),(.64,.142,archY+dr),(1,0,archY+dr)]
    for (a,x,y),(b,q,r) in zip(pts,pts[1:]):
        if u<=b:
            i=(u-a)/(b-a)
            return (-1 if t<.5 else 1)*(x+(q-x)*i),y+(r-y)*i
    return 0,archY+dr

def flare(s,z):
    # Swept shoulder return with changing section. Inner edge is outside
    # the complete steered tyre envelope even at the lower end of the flare.
    y0=.422 if J else .346
    a=archW
    cy=R+.03
    def line(add):
        if J:
            ts=[0,.0365,.085,.11,.187,.2095,.2305,.253,.32]
            return [arch_section(t,add) for t in ts+[.5]+[1-u for u in reversed(ts)]]
        rx,ry=a+add,archY-cy+add
        exponent=.59 if J else .87
        def pow1(x):return copysign(abs(x)**exponent,x)
        return [(-rx,y0)]+[(rx*pow1(cos(t)),cy+ry*pow1(sin(t))) for t in seq(pi,0,22)]+[(rx,y0)]
    def stations(r):
        for u,y in line(r):
            # Cut the bumper end at the break in the fascia. The inner
            # wheel well continues inside the moulding, out of sight.
            if J and u*z>0 and y<(.707 if z>0 else .672):
                h=.707 if z>0 else .672
                if y<.59:continue
                u=copysign((.321 if z>0 else .34)+r*.73,u)
                y=h
            yield u,y
    def path(x,dr):
        return [(s*x,y,z+u) for u,y in stations(dr)]
    def liner(x,r):
        return [(s*x,y,z+u*(1-.055*max(0,(y-.567)/.224) if u*z>0 and abs(u)>.265 else 1)) for u,y in stations(r)]
    edge=.112 if J else .056
    layers=[(W-.023,edge+.008),(W+.004,edge+.006),(trim-.018,edge-.005),
            (trim-.005,edge-.017),(trim,edge-.031),(trim-.001,.01),(trim-.008,.002),(trim-.027,0),(W-.025,0)]
    if J:
        layers=[(W-.023,.117),(W+.004,.115),(trim-.018,.095),
                (trim-.004,.061),(trim+.000177,.052),(trim+.000177,.027),(trim-.004,.011),
                (trim-.017,0),(W-.023,0)]
    rows=[path(x,r) for x,r in layers]
    patch('Formed wheel arch',clad,rows,(s,0,0),thickness=0,lip=0,project=False,sub=1 if stage>=2 else 0)
    core=.397 if J else .341
    fixed.surface(void,[path(trim-.026,.001),path(W-.021,.001),
                        liner(W-.078,.002),liner(core,.011)])
    d=1 if z>0 else -1
    if J:
        # Split the return at the bumper transition. Close the wheelhouse
        # through to the inner rail without a plate across the steered tyre.
        profile=[(.705,.315),(.625,.348),(.527,.384),(.488,.41),(.47,.415)] if z>0 else [
                 (.671,.329),(.595,.36),(.537,.39),(.459,.42),(.438,.425)]
        fixed.surface(void,[[(s*x,y,z+d*dz) for x in (.398,.596,.765)] for y,dz in profile])
        fixed.surface(bumper,[[(s*x,y,z+d*(dz+u)) for x,u in [(.735,0),(.764,.001),(.785,.018),(.77,.045)]]
                                for y,dz in profile])
        fixed.surface(void,[[(s*.402,y,z+d*dz),(s*.402,.402,z)] for y,dz in profile])
        fixed.surface(void,[[(s*x,y,z+d*dz) for x in (.405,.713)] for y,dz in
                            [profile[0],(.71,.446),(.62,.468),(.46,.473),profile[-1]]])
    # Black out the return underneath the headlight fascia.
    if d>0:
        fixed.surface(void,[[(s*x,y,z+dz) for x in (.46,W-.048)]
                           for y,dz in [(.596,.364),(.694,.318),(.76 if J else .71,.275),(archY-.018,.18)]])
    fixed.surface(void,[[(s*x,y,z+d*dz) for x in (.395,W-.092)]
                        for y,dz in [(y0,a-.002),(.568,a-.021),(.659,a-.077),(archY-.028,.211)]])
    fixed.surface(void,[[(s*x,y,z+d*dz) for x in (.404,W-.147)] for y,dz in [(y0+.02,a),(.564,a-.013),(.634,a-.059)]])
    centre=(core*s,cy,z)
    fixed.surface(void,[liner(core,.011),[centre]*len(path(core,.011))])
    # Stop the front/rear bulkheads and cabin floor short of the exposed liners.
    inner=liner(.405 if J else .355,.004)
    fixed.surface(void,[inner,[(p[0],.392,z) for p in inner]])
    # Tuck the inner rub strip into the light recess from behind.
    if z>0:
        fixed.surface(void,[[(s*x,y,dz) for x in (.46,W-.021)] for y,dz in [
            (.605,F-.059),(.66,F-.053),(.722,F-.091),(archY-.012,z+.183)]])
    if stage>=2:
        fixed.surface(seal,[path(W,edge+(.006 if J else .013)),path(W+.007,edge+(.004 if J else .008)),path(W+.009,edge+.002)])
        fixed.surface(seal,[path(trim-.012,.002),path(trim-.017,-.005),path(trim-.026,-.004)])

def rocker(s):
    rear,front=axles[1][0]+archW+.011,axles[0][0]-archW-.011
    def seam(z,t):
        out,bottom=t
        return s*(out-.018*(z*.75)**2),bottom,z
    section=[(W-.06,.471),(W+.003,.462),(W+.006,.438),(trim-.025,.426),
             (trim-.014,.416),(trim-.014,.393),(trim-.033,.361),(W-.098,.357)]
    section=[(x-(.036 if J else 0),y+(-.006 if J else -.025)) for x,y in section]
    patch('Rocker guard',bumper if J else clad,[[seam(z,t) for t in section]
          for z in [rear,rear+.035,0,front-.035,front]],(s,-.2,0),thickness=.009,lip=.002,sub=1,project=False)
    fixed.surface(seal,[[(s*(W-.018),.490 if J else .455,z),(s*(W-.01),.399 if J else .364,z)] for z in (rear,front)])

def provisional():
    if J:
        # Clay volumes only. No tread, hardware, lenses, interior, badges
        # or relief. Keep the datum planes for the fascia and light centres.
        for s in SIDES:
            for z,tr in axles:
                flare(s,z)
                fixed.spin(tyre,(s*tr,R,z),(s,0,0),[(.19,-.09),(.31,-.0975),(R,-.077),(R,.077),(.31,.0975),(.19,.09)],48)
                fixed.spin(rim,(s*tr,R,z),(s,0,0),[(.2,.06),(.2,.08)],32,True)
            fixed.surface(bumper,[[(s*(.842+x),y,z-x*.32) for x,y in rect(0,1.202,.202,.176,.024)] for z in (.346,.45)],True,True)
            for x,y,r,z in [(.477,.892,.106,F),(.624,.951,.038,F)]:
                fixed.spin(satin,(s*x,y,z),(0,0,1),[(r,-.048),(r,.007)],32,True)
        import sierra
        sierra.bumper_shell(True,True)
        sierra.bumper_shell(False,True)
        ring=sierra.fascia_outline()
        fixed.surface(enamel,[[(x,y,F+t-.022*(x/.72)**2) for x,y in rect(0,.873,1.447,.31,.035)] for t in (-.003,-.164)],True,True)
        fixed.surface(grille,[[(x,y,F+t-.022*(x/.72)**2) for x,y in ring] for t in (0,-.139)],True,True)
        fixed.spin(tyre,tail,(0,0,-1),[(R-.03,-.0975),(R,-.07),(R,.067),(R-.03,.0975),(.19,.0975)],48,True)
        return
    for s in SIDES:
        for z,tr in axles:
            flare(s,z)
            fixed.spin(tyre,(s*tr,R,z),(s,0,0),[(.19,-.089),(R-.03,-.092),(R,-.077),(R,.077),(R-.03,.092),(.19,.089)],48)
            fixed.spin(rim,(s*tr,R,z),(s,0,0),[(.197,.06),(.199,.09),(.167,.092),(.142,.075),(.05,.085)],32,True)
    for d,front in [(1,F),(-1,B)]:
        for m,lo,hi,z in [(clad,.374,.647,1.6975 if d==1 else B-.083),
                          (enamel,.647,capY,front)]:
            if d<0 and lo>.4:continue
            fixed.surface(m,[[(x,y,z-d*t) for x,y in rect(0,(lo+hi)*.5,W*2,hi-lo,.04)] for t in (0,.132)],True,True)
    fixed.spin(tyre,tail,(0,0,-1),[(R-.03,-.088),(R,-.07),(R,.067),(R-.03,.09),(.19,.09)],48,True)

def build(jimny):
    global fixed
    config(jimny)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.scene['wheelRadius']=R
    palette()
    fixed=Parts()
    build_master()
    shell_panels()
    if stage>=2:
        for s in SIDES:rocker(s)
    if stage<3:provisional()
    else:details()
    if fixed.verts:fixed.finish('Coachbuilt fittings')
    if J:
        import sierra
        sierra.organise()
    bpy.context.view_layer.update()
    # Preserve the editable SubD cage in its own disabled collection in the
    # source .blend. Export and occlusion sampling see finished surfaces only.
    helpers=bpy.data.collections.new('Design guides · excluded')
    bpy.context.scene.collection.children.link(helpers)
    helpers.objects.link(master)
    bpy.context.collection.objects.unlink(master)
    bpy.context.view_layer.layer_collection.children[helpers.name].exclude=True
    objs=list(bpy.context.view_layer.objects)
    print('TRIS',sum(sum(len(f.vertices)-2 for f in o.data.polygons) for o in objs),flush=True)
    file=OUT/(key if stage>=3 else f'{key}-p{stage}')
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    if stage>=3:bpy.ops.wm.save_as_mainfile(filepath=str(file)+'.blend',compress=True)
    if stage<3 or os.getenv('COACH_DRAFT'):
        bpy.ops.export_scene.gltf(filepath=str(file)+'.glb',export_format='GLB',export_extras=True,export_yup=True,use_visible=True)


def pressing(batch,m,profile,map3,t,bevel=.002):
    """Short rolled edge on a custom 2D boundary, looking out along local +d."""
    cx=sum(x for x,y in profile)/len(profile)
    cy=sum(y for x,y in profile)/len(profile)
    a=max(abs(x-cx) for x,y in profile)
    b=max(abs(y-cy) for x,y in profile)
    def row(f,z):
        return [map3(x+(cx-x)*f/a,y+(cy-y)*f/b,z) for x,y in profile]
    rings=[row(0,-t)]
    if bevel:rings.append(row(0,-bevel))
    rings.append(row(bevel,0))
    if J and m==enamel:
        # Isolate the painted face from the bevel. Averaging the rolled
        # edge over the entire filler cap made it reflect like a dome.
        rings.append(row(bevel+.0015,0))
    batch.surface(m,rings,True,True)

def rolling(z,track,s,spare=False):
    # Radial dimensions are absolute. No node carries a compensating scale.
    centre=(s*track,R,z) if not spare else tail
    axis=(s,0,0) if not spare else (0,0,-1)
    w=Parts() if not spare else fixed
    rubber=tyre if not spare else spare_mat
    width=.0975 if J else (.0945 if spare else .0875)
    def point(r,t,d):
        a,b=r*cos(t),r*sin(t)
        if spare:return centre[0]+a,centre[1]+b,centre[2]-d
        return s*(track+d),R+a,z+b
    def lathe(m,section,n=48,cap=False):
        w.spin(m,centre,axis,section,n,cap)
    # Continuous convex carcass and bead protection ribs. The raised blocks
    # taper in polar space right over the shoulder, rather than a square cut.
    depth=.010 if J else .007
    bead=.777 if J else .71
    lathe(rubber,[(.191,-bead*width),(.214,-.93*width),(.262,-width),
        (R-.04,-.955*width),(R-.018,-.87*width),(R-depth,-.75*width),
        (R-depth,.75*width),(R-.018,.87*width),(R-.04,.955*width),
        (R-.079,width),(.243,.984*width),(.207,.935*width),(.191,(bead if J else .72)*width)],48 if J else 56)
    for r,off in [(.218,.966),(R-.058,.987 if J else 1)]:
        lathe(rubber,[(r-.003,width*off-.003),(r,width*off+(.0008 if not spare else 0)),(r+.003,width*off-.003)],48)
    count=40 if J else 48
    for i in range(count):
        for j in (-1,0,1):
            phase=(.55*.392-.132)*.848 if J else .41
            t=(i+(phase if not j else 0))*tau/count
            def cleat(scale,dr):
                points=[]
                for u,v in ((-1,-1),(.72,-1),(1,-.55),(1,1),(-.72,1),(-1,.55)):
                    x=j*.546+u*.273*scale
                    a=t+(v*(.392 if J else .355)*scale+u*(1 if j<=0 else -1)*(.132 if J else .098))*tau/count
                    points.append(point(R+dr-.012*max(0,(abs(x)-.646)/.18)**2,a,x*width))
                return points
            if J:
                # No buried bottom cap under the carcass. Four relieved
                # corners provide a round shoulder in the rolling direction.
                top=cleat(.848,0)
                w.surface(rubber,[cleat(1,-depth-.002),cleat(.96,-.002),top],True)
                w.add(rubber,top,[tuple(range(len(top)))])
            else:w.surface(rubber,[cleat(1,-depth-.002),cleat(.96,-.002),cleat(.848,0)],True,True)
    if J and spare:
        # The JC's screw-on cover fully encloses the face of the steel
        # spare. Keep the rear dish and centre bore, omit hidden alloy.
        lathe(rim,[(.197,.076),(.195,-.075),(.183,-.073),(.167,-.037),(.095,-.047)],36)
        lathe(seal,[(.179,-.076),(.125,-.094),(.089,-.095),(.086,-.035)],24)
        return
    # Deep barrel, half-round bead flange, five forked spokes, machined faces.
    barrel=[(.19,-.077),(.183,-.074),(.179,.038),(.18,.064),(.188,.077),(.201,.077),(.205,.069)]
    if J:
        lathe(grille,barrel[:3],48)
        lathe(rim,barrel[2:],48)
    else:lathe(rim,barrel,48)
    lathe(satin,[(.185,.076),(.19,.080),(.201,.079),(.203,.076)],48)
    lathe(rim,[(.058,.01),(.078,.032),(.078,.049),(.061,.061),(.03,.062)],30,True)
    lathe(steel,[(.039,.061),(.034,.074),(.031,.076)],16 if J else 24,True)
    lathe(satin,[(.023,.076),(.023,.078)],16 if J else 20,True)
    # Dark backing and milled hub ring. Leave the openings around the disc
    # clear so the stationary pads can be seen as the spokes pass them.
    lathe(seal if J else grille,[(.192,-.068),(.183,-.066),(.162,-.042)],36)
    if J:lathe(seal,[(.197,-.076),(.181,-.078),(.165,-.062)],32)
    lathe(rim,[(.018,.078),(.014,.079)],12 if J else 16)
    if J:
        import sierra
        sierra.alloy(w,point,lathe,rubber)
    for i in range(5):
        a=tau*i/5
        for sign in (() if J else SIDES):
            sec=[
                 (.058,.012,.022,.054),(.095,.016,.019,.063),(.155,.022,.018,.072),(.187,.028,.023,.064)]
            def coord(t):
                r,f,h,d=t
                def local(u,v):
                    l=(f+h*u)*sign
                    return point(hypot(r,l),a+atan2(l,r),d+v)
                return [local(u,v) for u,v in [(-1,-.029),(1,-.029),(1,-.005),(.68,0),(-.61,0),(-1,-.005)]]
            spokes=list(map(coord,sec))
            w.surface(rim,spokes,True,True)
            w.surface(chrome,[[blend(row[3],row[4],u) for u in (.12,.69)] for row in [
                [tuple(Vector(p)+Vector(axis)*.00065) for p in ring] for ring in spokes]])
        p=point(.052,a+pi/5,0)
        w.spin(void,p,axis,[(.014,.06),(.014,.062)],9,True)
        w.spin(chrome,p,axis,[(.009,.062),(.009,.073),(.007,.075)],6,True)
    if spare:
        lathe(seal,[(.179,-.076),(.125,-.15)],24,True)
        return
    # Vented disc with open vanes between the two swept surfaces.
    for d in (-.023,-.009):
        lathe(steel,[(.065,d),(.145,d),(.145,d+.006),(.069,d+.006)],36)
    lathe(satin,[(.087,-.002),(.129,-.002)],36)
    vanes=18 if J else 24
    for i in range(vanes):
        a=i*tau/vanes
        w.surface(grille,[[point(r,a+r*.94,d) for r in (.105,.144)] for d in (-.017,-.009)])
    lathe(steel,[(.079,-.027),(.08,.011),(.06,.018)],24,True)
    corner=('F' if z>0 else 'R')+('L' if s>0 else 'R')
    if J:
        # Keep the contact edge exactly tangent without flattening the tread.
        for i,(x,y,zv) in enumerate(w.verts):
            if y<.000005 or y>2*R-.000005:
                w.verts[i]=(x,0 if y<R else 2*R,z)
    obj=w.finish(corner if J else 'Wheel '+corner,centre)
    obj['wheel']=True;obj['corner']=corner;obj['front']=z>0;obj['radius']=R
    cal=Parts()
    def pad(x,y,d):
        return point(.136+.01*cos(x*23)+y,-pi/2+x*7,d+.026)
    pressing(cal,scarlet,rect(0,0,.12,.038,.012,3),pad,.07,.005)
    pressing(cal,steel,rect(0,0,.092,.012,.004,2),lambda x,y,d:pad(x,y,d+.0016),.007,.001)
    cal.finish('Fixed caliper '+corner,centre)['caliperFor']=corner

def frame():
    # Keep a light rest-pose running gear assembly for the studio, LODs and
    # network copies. The local close camera uses the articulated counterpart.
    springs=Parts()
    for z,track in axles:
        d=1 if z>0 else -1
        if J or z<0:
            springs.bar(steel,(-track+.084,R,z),(track-.084,R,z),.046,12)
            springs.spin(grille,(.055,R,z),(1,0,0),[(.05,-.17),(.112,-.093),(.135 if J else .137,0),(.116,.08),(.054,.14)],16,True)
        springs.bar(grille,(.046,R,z),(0,.394,0),.035)
        for s in SIDES:
            x=(track-.185)*s
            springs.bar(steel,(x,R,z),(.32*s,.395,z-d*.68),.027)
            if not J and z>0:springs.bar(grille,(s*.12,.395,z),(s*.594,R,z),.032)
            spring=[(x+.049*cos(a),R+.026+t*(archY-R-.064),z+.049*sin(a))
                for t in seq(0,1,39) for a in [t*9*pi]]
            springs.mould(steel,spring,.010,5)
            springs.bar(satin,(x,R,z),(x,archY-.02,z),.016)
            springs.bar(amber,(x,R,z),(x,.59,z),.029)
    springs.finish('Articulated chassis')['suspension']=True
    ride=0
    for s in SIDES:
        fixed.bar(grille,(s*.338,.416+ride,B+.01),(s*.338,.418+ride,F-.01),.064)
    fixed.surface(void,[[(x,y,z) for x,y in rect(0,.455+ride,.747 if J else .654,.122,.043,2)] for z in (B+.006,F-.015)],True,True)
    fixed.bar(steel,(-.37,.349+ride,B+.16),(-.37,.336+ride,B-.042),.044,16)
    fixed.spin(void,(-.37,.336+ride,B-.042),(0,0,-1),[(.036,.0001),(.036,.001)],16,True)


def reduced(path,k):
    x=sum(p[0] for p in path)/len(path);y=sum(p[1] for p in path)/len(path)
    return [blend((x,y),p,k) for p in path]

def perforate(m,outer,holes,form,depth=.042):
    """Constrained triangulation of the metal BETWEEN apertures. No polygons
    behind the projectors or slots. Roll the flange back into each cavity."""
    points=[];edges=[]
    for path in [outer,*holes]:
        n=len(points)
        points.extend(map(Vector,path))
        edges.extend([(n+i,n+(i+1)%len(path)) for i in range(len(path))])
    pts,_,tris,_,_,_=delaunay_2d_cdt(points,edges,[],0,1e-7)
    # Label each constrained region explicitly. This also handles opposite
    # windings on the left and right mouldings.
    def inside(x,y,poly):
        odd=False
        for i,(ax,ay) in enumerate(poly):
            bx,by=poly[i-1]
            if (ay>y)!=(by>y) and x<ax+(bx-ax)*(y-ay)/(by-ay):odd=not odd
        return odd
    fs=[]
    for face in tris:
        x,y=sum((pts[i] for i in face),Vector((0.,0.)))/len(face)
        if inside(x,y,outer) and not any(inside(x,y,h) for h in holes):fs.append(face)
    fixed.add(m,[form(x,y,0) for x,y in pts],fs)
    for path in holes:
        rings=[(1,0),(.964,-.002),(.933,-.007),(.92,-depth)]
        fixed.surface(m,[[form(x,y,t) for x,y in reduced(path,k)] for k,t in rings],True)
    return holes

def dome(m,path,form,rise=.013,offset=0):
    fixed.surface(m,[[form(x,y,offset+rise*(1-k*k)) for x,y in reduced(path,k)]
                     for k in (1,.82,.54,.24,0)],True)

def dish(m,path,form,depth=.055):
    fixed.surface(m,[[form(x,y,t) for x,y in reduced(path,k)]
                     for k,t in [(.96,-.001),(.94,-.01),(.83,-.032),(.63,-depth),(0,-depth)]],True)

def beam(form,x,y,r,indicator=False,detail=False):
    a=Vector(form(x,y,0))
    unit=(Vector(form(x,y,.01))-a).normalized()
    def spin(mat,sec,n=28):
        if J and not detail:n=min(n,20 if indicator else 26)
        fixed.spin(mat,a,unit,[(k*r,z*r) for k,z in sec],n)
    spin(seal,[(1,-.28),(.998,-.03),(.961,.018),(.898,.014),(.884,-.25)],40)
    spin(amber if indicator else chrome,[(.892,-.103),(.815,-.142),(.62,-.329),(.33,-.43),(.05,-.46)],36)
    spin(grille,[(.52,-.34),(.456,-.125),(.401,-.093),(.28,-.091)])
    spin(amber if indicator else led,[(.385,-.17),(.373,-.054),(.307,-.008),(.15,.021),(0,.031)])
    if detail and J:
        spin(seal,[(.588,-.186),(.49,-.063),(.44,-.058),(.413,-.062)],40)
        spin(chrome,[(.49,-.071),(.482,-.047),(.445,-.034),(.42,-.038)],40)
        spin(led,[(.852,-.102),(.814,-.083),(.776,-.092)],44)
        spin(mirror,[(.339,-.024),(.31,.005),(.257,.041),(.135,.065),(0,.074)],36)
        spin(chrome,[(.371,-.062),(.349,.002),(.316,.002),(.304,-.032)],40)
        for i in range(24):
            t=tau*i/24
            def vane(k,h,u):return form(x+r*k*cos(t+u),y+r*k*sin(t+u),h*r)
            fixed.surface(satin if i%2 else chrome,[[vane(k,h,u) for k,h in [(.55,-.26),(.749,-.157)]] for u in (-.089,.084)])
    elif detail:
        spin(grille,[(.348,-.012),(.31,.026),(.27,.036),(0,.047)],32)
        spin(mirror,[(.237,.043),(.19,.064),(.133,.074),(0,.08)],32)
        spin(led,[(.211,.064),(.193,.067)],28)
        spin(satin,[(.77,-.172),(.754,-.081),(.71,-.08),(.695,-.255)],40)
        spin(led,[(.818,-.149),(.788,-.14)],40)
        for i in range(24):
            t=tau*i/24
            def vane(k,h,u):
                return form(x+r*k*cos(t+u),y+r*k*sin(t+u),h*r)
            fixed.surface(chrome,[[vane(k,h,u) for k,h in [(.49,-.31),(.691,-.19)]] for u in (-.032,.032)])
    spin(lens,[(.91,.004),(.802,.067),(.568,.105),(.277,.142),(0,.15)],40)

def radiator(path,form,chrome_rail=False):
    x0,x1=min(x for x,y in path),max(x for x,y in path)
    y0,y1=min(y for x,y in path),max(y for x,y in path)
    dish(void,path,form,.065)
    # A dark louver bank sits behind the rolled face of the inlet.
    rows=max(4,round((y1-y0)/.021))
    for k in range(1,rows):
        y=y0+(y1-y0)*k/rows
        fixed.surface(grille,[[form(x,y+dy,d) for x in seq(x0+.008,x1-.008,4)]
                              for dy,d in [(-.004,-.055),(.002,-.046),(.004,-.048)]])
    if x1-x0>.13:
        for i in range(1,round((x1-x0)/.025)):
            x=x0+i*.025
            fixed.surface(seal,[[form(x+dx,y,d) for y in (y0+.012,y1-.012)]
                                for dx,d in [(-.003,-.041),(0,-.034),(.003,-.041)]])
    if chrome_rail:
        for y in (y0+(y1-y0)*.35,y0+(y1-y0)*.73):
            fixed.surface(chrome,[[form(x,y+dy,d) for x in seq(x0+.004,x1-.004,12)]
                                  for dy,d in [(-.018,-.012),(-.012,.003),(.009,.004),(.017,-.008)]])

def crest(form,k=1):
    if J:
        profile=[(-.058,.027),(-.009,.063),(.055,.032),(.026,.012),(-.016,.031),(-.022,.025),
                 (.058,-.024),(.01,-.065),(-.056,-.032),(-.029,-.011),(.015,-.033),(.021,-.026)]
        pressing(fixed,chrome,[(x*k,y*k) for x,y in profile],form,.011*k,.003*k)
    else:
        for i in range(3):
            a=i*tau/3
            pressing(fixed,chrome,[((x*cos(a)-y*sin(a))*k,(x*sin(a)+y*cos(a))*k)
                 for x,y in [(0,.001),(.021,.036),(0,.071),(-.021,.036)]],form,.012*k,.0027*k)

def mini_face():
    top=capY-.003
    bottom=.624
    width=W-.013
    def form(x,y,t):
        u=abs(x)/width
        return x,y,F+t-.043*u*u-.011*u**16-.008*((y-bottom)/(top-bottom)-.5)**2
    border=rounded_loop(-width,width,bottom,top,.048,.036,16,5)
    def back(x,y):
        # The cut line on the curved wing moves forward towards the arch.
        # Follow that line instead of terminating the lamp return in a plane.
        z=1.42+.209*(capY-y)
        return copysign(W-.015,x) if abs(x)>.64 else x,y,z
    fixed.surface(enamel,[[form(x,y,0) for x,y in border],
                      [form(x*1.012,y,-.008) for x,y in border],
                      [back(x,y) for x,y in border]],True)
    centre=[(x*(1+.43*(y-.787)),y) for x,y in rect(0,.781,.692,.222,.037)]
    eyes=[[(s*(x+.167*(y-.769)),y+.033*(x-.5)) for x,y in rect(.515,.786,.278,.183,.034)] for s in SIDES]
    perforate(enamel,border,[centre,*eyes],form)
    radiator(centre,form,True)
    fixed.mould(chrome,[form(x,y,.001) for x,y in centre],.009,8,True)
    for s,path in zip(SIDES,eyes):
        dish(chrome,path,form)
        fixed.mould(seal,[form(x,y,.001) for x,y in path],.006,6,True)
        beam(lambda x,y,t:form(x,y,t-.014),s*.467,.786,.078,detail=True)
        beam(lambda x,y,t:form(x,y,t-.011),s*.592,.791,.043,True)
        for x in seq(.56,.621,8):
            fixed.bar(satin,form(s*x,.742,-.006),form(s*(x+.012),.854,-.006),.0014,5)
        dome(lens,path,form,.018,.002)
    pressing(fixed,seal,rect(0,.783,.132,.14,.026,3),lambda x,y,d:form(x,y,d+.006),.024)
    crest(lambda x,y,t:form(x,y+.783,t+.019))
    fixed.surface(void,[[form(x,h,-.004) for x in seq(-width+.018,width-.018,30)] for h in (top-.005,top+.005)])
    fixed.surface(void,[[(x,y,F-.096) for x in (-W+.049,W-.049)] for y in (.63,capY-.018)])

def word(label,loc,width,mat,back=False):
    text=bpy.data.curves.new(label,'FONT')
    text.body=label
    text.align_x='CENTER';text.align_y='CENTER'
    text.space_character=1.13
    text.extrude=.043 if J and label=='JIMNY' else .006
    text.resolution_u=3
    obj=bpy.data.objects.new(label,text)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler=(pi*.5,0,pi if back else 0)
    obj.location=xyz(loc)
    text.materials.append(mat)
    bpy.context.view_layer.update()
    s=width/obj.dimensions.x
    obj.scale=(s,s,s)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True);bpy.context.view_layer.objects.active=obj
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    obj.select_set(False)

def mini_lamps(path,form):
    dish(chrome,path,form,.042)
    fixed.mould(seal,[form(x,y,.001) for x,y in path],.005,6,True)
    x=sum(x for x,y in path)/len(path);y=sum(y for x,y in path)/len(path)
    for i,mat in enumerate((amber,stop,stop,satin)):
        u,v=x,y+(1.5-i)*.062
        w,h=.094,.057
        part=rect(u,v,w,h,.011,2)
        pressing(fixed,mat,part,lambda a,b,c:form(a,b,c-.008),.024,.004)
        for j in range(4):
            q=u+w*(j-1.5)*.177
            fixed.bar(mat,form(q,v-h*.35,-.007),form(q,v+h*.35,-.007),.0025,5)
        dome(red if mat==stop else lens,part,form,.007,.002)
    dome(lens,path,form,.012,.003)

def mini_valance(d):
    front=d>0
    z0=1.6672 if front else B-.077
    bot=.333 if front else .35
    top=.632 if front else .653
    w=.714
    mat=clad
    def form(x,y,t):
        u=abs(x)/w
        return x,y,z0+d*(t-(.055 if front else .018)*u*u-(.032 if front else .016)*u**10-.015*((top-y)/(top-bot))**3)
    outer=rounded_loop(-w,w,bot,top,.066,.056,18,4,5)
    # Wrap the bumper round both cheeks, with a second support edge before
    # the return. The arrestor and plate sit forward of the lower intake.
    bz=1.519 if front else -1.502
    def wrap(p,f):
        x,y=p
        a=form(x,y,0)
        return (x*(1+.044*sin(f*pi*.9)),y+(top-y)*.06*f,blend(a,(x,y,bz),f)[2])
    fixed.surface(mat,[[wrap(p,t) for p in outer] for t in (0,.12,.34,.75,1)],True)
    # The lower valance rolls away under the cooling pack.
    lip=[(bot+.018,.76,-.003),(bot-.001,.747,.003),(bot-.024,.659,-.006),
         (bot-.039,.608,-.023),(bot-.042,.575,-.066)]
    fixed.surface(mat,[[form(x*span,y,t) for x in seq(-.837,.837,18)] for y,span,t in lip])
    if front:
        intake=rect(0,(top+bot)*.5,.798,.193,.027)
        fog=[oval(s*.535,(top+bot)*.5,.082,.082) for s in SIDES]
        perforate(mat,outer,[intake,*fog],form,.052)
        radiator(intake,form)
        for s in SIDES:
            beam(form,s*.535,(top+bot)*.5,.074)
        eyes=[rect(s*.592,.798,.13,.288,.032) for s in SIDES]
        def rear(x,y,d):
            return x,y,B-.051-d+.12*(abs(x)-.54)
        for s,p in zip(SIDES,eyes):
            outer2=rect(s*.592,.796,.161,.32,.036)
            perforate(clad,outer2,[p],rear,.032)
            fixed.surface(clad,[[rear(x,y,d) for x,y in reduced(outer2,k)]
                                for k,d in [(1,0),(1.05,-.01),(1.14,-.095)]],True)
            mini_lamps(p,rear)
    else:
        tails=[rect(s*.546,.47,.165,.044,.014) for s in SIDES]
        perforate(mat,outer,tails,form)
        for path in tails:
            dish(stop,path,form,.024)
            dome(red,path,form,.007)
    # Millimetre datums are the same as offroad/recovery.js.
    x,y,z=(0,.373,1.683) if front else (-.015,.335,-1.59)
    perforate(steel,rect(x,y,.157,.052,.022,3),[rect(x,y,.113,.024,.011,3)],lambda u,v,t:(u,v,z+d*t),.012)
    fixed.surface(steel,[[(u,v,z+d*t) for u,v in rect(x,y,.157,.052,.022,3)] for t in (0,-.045)],True)
    pressing(fixed,void,rect(x,y,.113,.024,.011,3),lambda u,v,t:(u,v,z+d*(t+(-.0008 if front else .0001))),.01,.001)
    a=.499 if front else .775
    px=0 if front else -.352
    pz=z0+d*.023 if not px else B-.032
    label='PAJERO MINI'
    for m,wid,h,dist in [(seal,.348,.121,0),(amber,.331,.107,.005)]:
        pressing(fixed,m,rect(px,a,wid,h,.009,2),lambda u,v,t:(u,v,pz+d*(t+dist)),.032,.002)
    word(label,(px,a,pz+d*.007),.29,void,not front)


def details():
    global spare_mat
    spare_mat=finish('Rear spare','16191b' if J else '1c1f23',.85 if J else .78)
    if J:
        import sierra
        sierra.assemble()
        return
    mini_face()
    frame()
    for s in SIDES:
        mini_valance(s)
        for z,track in axles:
            flare(s,z)
            rolling(z,track,s)
    rolling(0,0,1,True)
    cabin()
    hardware()


def cabin():
    # The right-hand steering axis coincides with the in-game driver's hands.
    x0=-.319
    upper=belt-.047
    post=glassY-(.208 if J else .16)
    for s in SIDES:
        for rear in (False,True):
            # Rear seats sit between the wheel housings. Allow for the
            # inward shoulder of a tilted live axle at full compression.
            x=s*((.231 if J else .209) if rear else .316)
            seat_scale=(.94 if J else .856) if rear else 1
            z=-.967 if rear else -.289
            a=.68 if rear else .608
            fixed.surface(leather,[[(x+u,y,z+.158+w) for u,w in rect(0,0,r*seat_scale,.476,.068,2)]
                                  for y,r in [(.498,.39),(a+.039,.465),(a+.103,.45),(a+.122,.402)]],True,True)
            fixed.surface(cloth,[[(x+u,y,z+.19+w) for u,w in rect(0,0,.341,.312,.062,2)]
                                  for y in (a+.105,a+.127)],True,True)
            height=(post-.138 if rear else post-.106)
            def cushion(y,width,base):
                return [(x+u,y,z+v+base-(y-a)*.155) for u,v in rect(0,0,width*seat_scale,.19,.076,3)]
            fixed.surface(leather,[cushion(y,w,b) for y,w,b in [
                (a+.042,.344,.008),(a+.104,.439,.015),(a+.27,.459,0),
                (height-.11,.453,0),(height-.025,.378,-.008),(height,.312,-.012)]],True,True)
            def insert(u,y,t):return x+u,y,z+.107-(y-a)*.155+t
            pressing(fixed,cloth,rect(0,(height+a+.102)*.5,.315,height-a-.154,.056,3),insert,.048,.009)
            for u in (-.148,.148):
                fixed.mould(leather,[insert(u,y,.007) for y in seq(a+.196,height-.089,4)],.015,6)
            for u in (-.068,.068):
                fixed.bar(satin,(x+u,height-.012,z-.089),(x+u,height+.093,z-.089),.008)
            fixed.surface(leather,[[(x+u,height+dy,z-.083+v) for u,v in rect(0,0,w,h,.058,3)]
                            for dy,w,h in [(.046,.22,.11),(.066,.273,.151),(.204,.261,.146),(.231,.214,.108)]],True,True)
        # Door pocket, belt rail, switches, latch, lower speaker.
        def card(u,v,t):return s*(.619-t),v,u
        pressing(fixed,leather,rect(.018,.745,1.115,.55,.054,3),card,.056,.014)
        pressing(fixed,cloth,rect(-.952,archY+.093,.813,.148,.029,2),card,.042,.008)
        pressing(fixed,cloth,rect(.006,.811,.844,.22,.059,3),lambda u,v,t:card(u,v,t+.015),.025,.009)
        pressing(fixed,leather,rect(.026,.772,.626,.063,.029,2),lambda u,v,t:card(u,v,t+.071),.093,.012)
        pressing(fixed,satin,rect(.241,.881,.122,.027,.012,2),lambda u,v,t:card(u,v,t+.024),.023)
        fixed.spin(grille,card(.334,.629,.007),(s,0,0),[(.082,-.012),(.087,.009)],20,True)
        fixed.bar(seal,(s*.599,.566,s1+.014 if J else -.535),(s*.56,post+.069,s1+.006 if J else -.547),.023,8)
    # Padded dash, fascia, instrument binnacle, bezels, gear and transfer levers.
    fixed.surface(leather,[[(u,y,v) for u,v in rect(0,.564,w,h,.069,4)] for y,w,h in [
        (.623,1.108,.269),(.761,1.251,.34),(upper-.048,1.351,.407),(upper,1.303,.348)]],True,True)
    fixed.surface(leather,[[(u,v,z) for u,v in rect(x0,upper-.023,.424,.231,.065,3)] for z in (.376,.579)],True,True)
    for x in (-.534,-.412,-.236,.506):
        h=upper-(.029 if -.49<x<0 else .094)
        fixed.spin(grille,(x,h,.369),(0,0,-1),[(.066,-.03),(.067,.016)],16,True)
        fixed.hoop(satin,(x,h,.349),(0,0,1),.061,.005,16,4)
        fixed.bar(amber,(x,h,.348),(x-.021,h+.032,.348),.003,5)
    def screen(x,y,d):return x,y,.356-d
    pressing(fixed,seal,rect(.014,upper-.003,.253,.168,.02,3),screen,.047,.005)
    pressing(fixed,mirror,rect(.014,upper,.213,.122,.009,2),lambda x,y,d:screen(x,y,d+.005),.006)
    for x in (-.076,0,.076):
        fixed.spin(satin,(x,upper-.149,.37),(0,0,-1),[(.027,0),(.025,.027)],12,True)
    fixed.surface(leather,[[(x,y,z) for x,z in rect(0,-.063,w,.762,.048,2)]
                     for y,w in [(.462,.244),(.65,.231),(.678,.189)]],True,True)
    for z in (.124,-.082):
        fixed.bar(steel,(0,.637,z),(0,.822,z-.032),.018)
        fixed.spin(leather,(0,.822,z-.032),UP,[(.023,-.026),(.034,.009),(.029,.031)],12,True)
    p=(x0,1.101 if J else 1.124,.281)
    axis=(0,.33,-1)
    fixed.bar(leather,(x0,.972,.52),p,.051,12)
    fixed.hoop(leather,p,axis,.171,.021,32,8)
    fixed.spin(leather,p,axis,[(.076,-.023),(.083,.012),(.069,.031)],20,True)
    for u,v in [(.164,.019),(-.164,.019),(0,-.161)]:
        fixed.bar(steel,p,(x0+u,p[1]+v,p[2]+v*.33),.036,8,.017)
    crest(lambda u,v,t:(x0+u,p[1]+v,p[2]-.033+v*.33-t),.34)
    # Headliner, rear-view mirror and protective bulkheads.
    head=glassY+(.035 if J else .041)
    fixed.surface(shell,[[(u,y,v) for u,v in rect(0,-.514,w,h,.13,4)] for y,w,h in
                  [(head,1.133,1.769 if J else 1.543),(head+.036,1.119,1.64 if J else 1.48)]],True,True)
    m=.342 if J else .24
    fixed.bar(seal,(0,head,m-.039),(0,glassY-.064,m),.014)
    pressing(fixed,seal,rect(0,glassY-.07,.231,.081,.021,3),lambda x,y,t:(x,y,m-.029-t),.042,.006)
    pressing(fixed,mirror,rect(0,glassY-.07,.21,.062,.015,2),lambda x,y,t:(x,y,m-.03-t),.013)
    pressing(fixed,leather,rect(0,-.023,1.252,1.314,.087,3),lambda x,z,t:(x,.538+t,z),.083)
    pressing(fixed,leather,rect(0,archY+.093,1.177,.165,.029,2),lambda x,y,t:(x,y,B+.14+t),.061)

def hardware():
    for s in SIDES:
        # Rounded mirror pod on a cast pedestal.
        x=.842 if J else .797
        z=.396 if J else .437
        y=belt+(.132 if J else .137)
        fixed.mould(bumper,[(s*.674,belt+.015,z+.04),(s*.728,y-.081,z+.012),(s*x,y-.07,z)],.031,9)
        def pod(u,v,t):
            return s*(x+u),y+v,z+t-u*(.32 if J else .18)
        path=rect(0,0,.207 if J else .185,.176 if J else .157,.032 if J else .05,4)
        fixed.surface(bumper if J else enamel,[[pod(u,v,t) for u,v in reduced(path,k)] for t,k in
                    [(-.043,.97),(-.021,1),(.025,.98),(.059,.84),(.079,.48),(.084,.12)]],True,True)
        pressing(fixed,seal,reduced(path,.964),lambda u,v,t:pod(u,v,-.046-t),.013,.003)
        pressing(fixed,mirror,reduced(path,.851),lambda u,v,t:pod(u,v,-.047-t),.009)
        if J:fixed.mould(lens,[pod(u,-.011,.087-u*u*2.7) for u in seq(-.012,.094,8)],.009,5)
        else:fixed.mould(lens,[pod(u,-.02,.079-u*u*2) for u in seq(-.082,.082,6)],.009,5)
        height=capY-.094
        mid=s1+(.190 if J else .144)
        def pull(u,v,d):
            return (s*(W+.027+d-.019*(u/.104)**4),height+v,mid+u)
        pressing(fixed,enamel if J else satin,rect(0,0,.157 if J else .185,.036,.014,3),pull,.031,.006)
        for u in (-.079,.079):
            fixed.bar(bumper,(s*(W-.009),height,mid+u),pull(u,0,-.009),.021,10)
        fixed.spin(chrome,(s*(W+.004),height-.044,mid-.073),(s,0,0),[(.011,-.002),(.011,.005)],12,True)
        if J:
            pressing(fixed,amber,rect(.696,.888,.064,.035,.014,3),lambda z,y,d:(s*(W+.0065+d),y,z),.014)
        else:
            pressing(fixed,amber,rect(.798,.873,.086,.029,.01,2),lambda z,y,d:(s*(W+.007+d),y,z),.018)
            pressing(fixed,clad,rect(.068,.558,1.038,.091,.029,3),lambda z,y,d:(s*(W+.016+d),y,z),.022,.008)
        # Flexible rear mud guards, fuel door and rear gate hardware.
        for axle,_ in ([] if J else axles):
            z0=axle-archW-.009
            pressing(fixed,bumper,rect(s*(trim-.112),.376,.189,.177,.022,2),
                     lambda x,y,d:(x,y,z0+d+(y-.39)*.136),.011)
        if J and s<0:
            # The rear lower corner is clipped along the top of the arch.
            path=[(-.842,.932),(-.842,1.003),(-.839,1.013),(-.829,1.018),
                  (-.681,1.018),(-.668,1.013),(-.665,1.002),(-.665,.897),
                  (-.669,.888),(-.679,.885),(-.765,.885),(-.781,.891),(-.828,.919)]
            fixed.mould(void,[(s*(W+.0074),v,u) for u,v in path],.0023,6,True)
            pressing(fixed,enamel,reduced(path,.955),lambda z,y,d:(s*(W+.0075+d),y,z),.008,.0015)
        elif not J and s<0:
            fixed.mould(seal,[(s*(W+.002),v,u) for u,v in rect(-.708,capY-.084,.144,.123,.02,3)],.0021,5,True)
        # Wiper arms and curved blades follow the lower cowl.
        a=s*.276
        def pane(u,k):
            x,h,z=at(u,17.92+k)
            return x,h,z+.018
        if not J:fixed.mould(seal,[pane(t,.195*(1-i/8)) for i,t in enumerate(seq(2.17*s,2.17*s-2.67,8))],.007,5)
        if J:
            # Long dark blades follow the base of the windscreen, with a
            # second arm at each articulated spindle.
            x0=.389*s
            x1=.316*s-.108
            def glass_pt(x,h):
                return x,h,.717-.673*(h-belt)-.07*x*x
            a=glass_pt(x0,belt+.086)
            c=glass_pt(x1,belt+.121)
            fixed.bar(bumper,(x0,belt+.055,.746),a,.012)
            fixed.bar(steel,a,c,.006)
            fixed.mould(seal,[glass_pt(x,belt+.121-(x-x1)*.056) for x in seq(x1-.218,x1+.218,7)],.009,6)
        else:fixed.bar(bumper,(s*.417,belt+.004,.68),pane(2.17*s-1.3,.1),.008)
    if J:
        # The spindle bridges the recessed tail glass to the arm.
        fixed.spin(bumper,(.43,belt+.118,B+.041),(0,0,-1),[(.023,-.01),(.021,.04),(.012,.044)],12,True)
        fixed.bar(seal,(.43,belt+.118,B),(.298,belt+.201,B+.009),.012)
        fixed.bar(seal,(.095,belt+.193,B+.014),(.492,belt+.216,B+.01),.009)
    else:
        fixed.bar(seal,(0,belt+.047,B-.003),(.235,belt+.087,B-.012),.009)
        fixed.bar(seal,(.094,belt+.075,B-.017),(.484,belt+.102,B-.017),.009)
    pressing(fixed,seal,rect(0,glassY+(.045 if J else -.008),.171 if J else .302,.058,.015,3),lambda x,y,t:(x,y,at(22,20.55)[2]-.03-t),.066)
    pressing(fixed,stop,rect(0,glassY+(.045 if J else -.008),.143 if J else .261,.031,.01,3),lambda x,y,t:(x,y,at(22,20.55)[2]-.034-t),.011)
    if J:return
    for h in (.745,.994):
        pressing(fixed,bumper,rect(.512,h,.109,.042,.012,2),lambda x,y,d:(x,y,B+.003-d),.043)
    fixed.bar(bumper,(-.453,.951,B-.016),(-.315,.951,B-.015),.019,8)
    word('PAJERO MINI',(-.342,.672,B-.018),.203,steel,True)
    word('MITSUBISHI',(-.338,.903,B-.014),.225,steel,True)
