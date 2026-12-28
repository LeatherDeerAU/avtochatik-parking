"""Mitsubishi H58A. Independent half sections in metres, X left, Y up, Z forward.

The untrimmed guide and the separate folded stampings are evaluated from the
same control rows. No projection onto the Sierra shell.
"""
import os
from math import cos, sin, sqrt, pi, tau
import studio as b
from mathutils import Vector
from studio import seq, blend, rect
import mini as trim

BELT, HEADER = 1.054, 1.592
A, C = .644, -1.528
LIP, SHUT = .7375, .0042


def mix(a,c,k):
    return a+(c-a)*k


def section(path,t):
    for p,q in zip(path,path[1:]):
        if t<=q[0]:
            return blend(p[1:],q[1:],max(0,(t-p[0])/(q[0]-p[0])))
    return path[-1][1:]


def panel(name,mat,rows,n,*,loop=False,lip=0,wall=0):
    return b.patch(name,mat,rows,n,project=False,wrap=loop,thickness=wall,lip=lip)


def recess(path,axis,half=.006,depth=.003):
    """Black return recessed behind a real gap."""
    p=[Vector(x) for x in path]
    normal=Vector(axis).normalized()
    def line(k):
        return [v-depth*normal+k*half*normal.cross(p[min(i+1,len(p)-1)]-p[max(0,i-1)]).normalized()
                for i,v in enumerate(p)]
    lo,hi=line(-1),line(1)
    b.fixed.surface(b.void,[lo,hi,[v-.009*normal for v in hi],[v-.009*normal for v in lo],lo])


# Stations through the rocker, lower swage and shoulder
WAIST=[(.334,.671),(.419,.698),(.433,.700),(.567,.707),(.596,.7085),(.601,.708),
       (.607,.705),(.611,.7045),(.62,.705),(.756,.71),(.87,.7115),(.918,.710),
       (.926,.708),(.934,.706),(.954,.705),(.979,.703),(1.029,.691),(1.046,.684),(BELT,.68)]


def side(s,z,y,t=0):
    return s*(section(WAIST,y)[0]-.0049*z*z+t),y,z


def joint(d,y):
    return d*section([(.427,.54),(.433,.566),(.451,.585),(.50,.6),(.6,.612),
               (.873,.62),(1.0,.62),(BELT,.614)] if d==1 else
              [(.427,.476),(.433,.506),(.451,.527),(.50,.539),(.6,.548),
               (.873,.56),(1.0,.56),(BELT,.559)],y)[0]


def doors(s):
    ys=sorted({.427,.433,.451,.5,*[v for v,x in WAIST if v>.427]})
    for k in (0,-1,1):
        def row(y):
            a,c=joint(-1,y),joint(1,y)
            if k==-1:a,c=-.643,a-SHUT/2
            elif k==1:a,c=c+SHUT/2,.653
            else:a,c=a+SHUT/2,c-SHUT/2
            return [side(s,z,y) for z in seq(a,c,2 if k else 9)]
        if k:
            # Turn in at the actual door shut only. A bevel on the opposite
            # (construction) edge would look like a second door from afar.
            rows=[row(y) for y in ys]
            for r in rows:
                x,y,z=r[-1 if k<0 else 0]
                if k>0:r.reverse()
                r.append((x-s*.009,y,z))
            panel('Wing root',b.enamel,rows,(s,0,0))
            recess([side(s,joint(k,y),y) for y in ys],(s,0,0))
        else:
            panel('Door skin',b.enamel,[row(y) for y in ys],(s,0,0),wall=.011,lip=.0015)
    recess([side(s,z,.425) for z in seq(-.65,.66,9)],(s,0,0))
    guide.surface(b.enamel,[[side(s,z,y) for z in seq(-.643,.653,6)] for y in ys])
    rows=[[(s*(x-.004*z*z),y,z) for z in seq(-.744,.754,12)]
          for x,y in [(.616,.331),(.68,.333),(.699,.342),(.703,.35),(.712,.38),
                      (.715,.401),(.714,.411),(.706,.42),(.697,.423),(.683,.423)]]
    panel('Rocker · rolled sill',b.clad,rows,(s,0,0))
    for j in (0,-1):
        cap=[r[j] for r in rows]
        b.fixed.surface(b.bumper,[cap,[(s*.61,y,z) for x,y,z in cap]])
    b.group('Door · aperture returns')


# Wheel opening and outer draw line. The final stations are also the
# start of the corner bumper tooling, so the reveal follows the wheel.
WELL=[(-.397,.342),(-.398,.417),(-.39,.485),(-.375,.546),(-.352,.611),
      (-.318,.666),(-.273,.709),(-.218,.74),(-.152,.757),(-.076,.765),
      (0,.767),(.08,.765),(.151,.757),(.212,.741),(.256,.718)]
DRAW=[(-.492,.342),(-.492,.417),(-.487,.492),(-.47,.563),(-.446,.643),
      (-.405,.724),(-.35,.786),(-.277,.829),(-.188,.851),(-.093,.861),
      (0,.864),(.1,.863),(.2,.854),(.29,.836),(.392,.718)]


def opening(d):
    return ([(.342,.385),(.411,.397),(.498,.391),(.58,.365),(.641,.33),(.685,.289),(.718,.256)]
            if d>0 else [(.342,.389),(.416,.397),(.498,.391),(.581,.365),(.636,.333),(.674,.304)])


def arch_edge(d,y):
    return (1.145 if d>0 else 1.135)+section(opening(d),y)[0]


def pressed(s,d,u,y,k):
    z=d*((1.145 if d>0 else 1.135)+u)
    x=abs(side(s,z,y)[0])
    rise=section([(0,.725),(.026,.734),(.064,LIP),(.135,.737),(.4,.734),(.66,.728),(.82,mix(x,.728,.44)),(.94,x+.001),(1,x)],k)[0]
    fade=max(0,1-(y-.343)/.115)
    return s*(rise-.022*fade*fade),y,z


def fair(rows):
    """Refine the radial rows together, preserving their common endpoints."""
    def cubic(points):
        refined=[]
        for i,(p,q) in enumerate(zip(points,points[1:])):
            prev=points[max(0,i-1)]
            nxt=points[min(len(points)-1,i+2)]
            refined.extend([p,tuple((9*(u+v)-a-c)/16 for a,u,v,c in zip(prev,p,q,nxt))])
        return refined+[points[-1]]
    return [[(min(LIP,max(-LIP,x)),y,z) for x,y,z in cubic(points)] for points in rows]


def arch(s,d):
    well,draw=(WELL,DRAW) if d>0 else (WELL+[(.285,.696),(.304,.674)],DRAW[:-1]+[(.348,.811),(.382,.771),(.407,.674)])
    zz=1.145 if d>0 else 1.135
    def ring(k):
        return [pressed(s,d,*blend(p,q,k),k) for p,q in zip(well,draw)]
    rows=[ring(k) for k in (0,.026,.064,.135,.4,.66,.82,.94,1)]
    edge=[(s*.681,y,z) for x,y,z in rows[0]]
    panel('Formed wheel arch · drawn quarter',b.enamel,fair([edge,*rows]),(s,0,0))
    guide.surface(b.enamel,rows)
    path=fair([edge])[0]+[(s*.7,y,d*arch_edge(d,y)) for y,u in reversed(opening(d)[:-1])]
    b.fixed.surface(b.void,[[(s*x,y+.002,z) for _,y,z in path] for x in (.697,.514,.362)])
    # Fold the ends away from the contact patch.
    for i in [0,-1]:
        _,y,z=path[i]
        b.fixed.surface(b.bumper,[[(s*x,y+v,z+v*d*(1 if i==0 else -1)*.35)
            for x in (.51,.6,.678)] for v in (0,.028)])
    b.fixed.surface(b.void,[[(s*.363,y,z) for _,y,z in path],[(s*.363,.358,z) for _,y,z in path]])
    b.group('Liner · pressed inner tub')
    top=.878 if d>0 else .922
    def border(i):
        u,y=draw[i]
        if i<=2:return side(s,d*(zz-.492),y)
        if i<=5:return side(s,d*(zz-.492),[.599,.711,.814][i-3])
        z=mix(zz-.492,1.552 if d>0 else 1.542,(i-6)/(len(draw)-7))
        return side(s,d*z,top)
    outer=[border(i) for i in range(len(draw))]
    fill=[[blend(a,c,k) for a,c in zip(rows[-1],outer)] for k in (0,.18,.58,1)]
    # Preserve straight edges at the vertical/longitudinal split.
    fill2=fair(fill)
    for i in range(len(fill2)):
        if i==len(fill2)-1:
            for j in range(len(outer)-1):fill2[i][2*j+1]=blend(outer[j],outer[j+1],.5)
    panel('Quarter · shoulder',b.enamel,fill2,(s,0,0))
    guide.surface(b.enamel,fill)
    return [row[-1] for row in rows]


def front_edge(x):
    return 1.641-.112*x*x-.049*(abs(x)/.708)**12


def hood_y(x,z):
    t=(1.63-z)/.9
    crown=section([(0,.889),(.04,.909),(.094,.922),(.26,.952),(.55,.997),(.82,1.033),(1.15,1.061)],t)[0]
    ridges=section([(0,.021),(.193,.02),(.26,.017),(.315,.006),(.351,.001),(.452,0),
                    (.495,.004),(.511,.01),(.568,.01),(.64,.002),(.708,-.029)],abs(x))[0]
    return crown+ridges*min(1,max(0,t*6))


def hood():
    for s in b.SIDES:
        xs=[0,.097,.192,.259,.303,.327,.352,.403,.451,.491,.51,.542,.563,.598]
        ts=[0,.008,.021,.047,.09,.18,.32,.5,.68,.83,.94,1]
        def p(x,t):
            z=mix(front_edge(x),.803-.318*x*x,t)
            y=hood_y(x,z)-.009*max(0,1-t/.021)**2
            return s*x,y,z
        rows=[[p(x,t) for x in xs] for t in ts]
        edge=[(x,.878,z-.001) for x,y,z in rows[0]]
        panel('Bonnet · power dome',b.enamel,[edge,*rows],(0,1,0),wall=.008,lip=.0015)
        guide.surface(b.enamel,rows)
        recess([p(.600,t) for t in ts],(0,1,0),depth=.0018)
        recess(edge,(0,.35,1),.008)
        wing=[]
        for t in ts:
            row=[p(x,t) for x in (.602,.621,.644,.663)]
            z=mix(1.552,.653,t)
            end=side(s,z,.878)
            y=max(.903,hood_y(.664,z))
            row.extend([(s*.686,y-.004,z+.008*(1-t)),(s*.701,y-.014,z),(s*.705,y-.021,z),end])
            wing.append(row)
        wing.insert(0,[(x,.878,z) for x,y,z in wing[0]])
        panel('Wing · upper return',b.enamel,wing,(s,.7,0))
        guide.surface(b.enamel,wing)
    b.group('Nose · bonnet returns')

def post(d,t):
    return mix(A,.155,t)+.05*t*(1-t)-.013*t**8 if d>0 else mix(C,-1.321,t)-.159*t*(1-t)+.007*t**8


def rail(z,t):
    return side(1,z,BELT)[0]-.066*t-.023*t*t


def glasshouse(s,z,t):
    return s*rail(z,t),mix(BELT,HEADER,t),z


def screen(d,u,t):
    z=post(d,t)
    camber=mix(.143,.044,t) if d>0 else -.072
    return rail(z,t)*u,mix(BELT,HEADER,t),z+camber*(1-u*u)


def opening_glass(name,form,n,shade,left,right,lo,hi,rx,ry):
    """Both faces of each reveal and its curved glazing share one UV domain.
    A transfinite grid keeps the lens free from a central triangle fan.
    """
    def ring(a,offset):
        path=b.rounded_loop(0,1,0,1,.0001+rx*a,.0001+ry*a,12,8,4)
        return [Vector(form(mix(u,mix(left(v),right(v),u),a),mix(v,mix(lo,hi,v),a)))+
                Vector(n)*offset for u,v in path]
    rows=[ring(0,0),ring(.58,0),ring(.93,0),ring(1,-.001),ring(1.02,-.014)]
    panel(name,b.enamel,rows,n,loop=True)
    b.fixed.surface(b.seal,[ring(.988,-.006),ring(1,0),ring(1.07,.0005),ring(1.17,-.005),ring(1.25,-.011)],True)
    b.fixed.surface(b.void,[ring(1.14,-.005),ring(1.29,-.006)],True)
    e=ring(1.22,-.007)
    def pt(i):return e[(2+i)%len(e)]
    def co(i,j):
        u,v=i/16,j/12
        r=Vector(blend(pt(i),pt(-12-i),v))
        c=Vector(blend(pt(-j),pt(16+j),u))
        base=Vector(blend(blend(pt(0),pt(16),u),blend(pt(-12),pt(28),u),v))
        return r+c-base+Vector(n)*(.041*u*(1-u)*v*(1-v))
    panel('Glass · '+name,shade,[[co(i,j) for i in range(17)] for j in range(13)],n)
    guide.surface(b.enamel,[[form(i,j) for i in seq(0,1,8)] for j in seq(0,1,7)])
    b.group('Glass · recessed reveal')


def roof():
    def crown(u,v):
        x,y,z=screen(-1,u,1)
        z=mix(z,screen(1,u,1)[2],v)
        y+=section([(0,.043),(.56,.038),(.82,.028),(.952,.017),(.981,.012),(.996,.006),(1,0)],abs(u))[0]
        return u*rail(z,1),y-(.022*(1-abs(u)**3))*(2*v-1)**8,z
    us=[-1,-.996,-.981,-.952,-.92,-.82,-.56,-.27,0,.27,.56,.82,.92,.952,.981,.996,1]
    vs=[0,.006,.02,.08,.23,.5,.75,.9,.962,.99,1]
    rows=[[crown(u,v) for u in us] for v in vs]
    for i,d in ((0,-1),(-1,1)):
        rows.insert(0 if i==0 else len(rows),[screen(d,u,1) for u in us])
    panel('Roof · transverse crown',b.enamel,rows,(0,1,0))
    guide.surface(b.enamel,rows)
    for s in b.SIDES:
        b.fixed.mould(b.seal,[crown(s*.919,v) for v in vs],.0038,6)
    b.group('Roof · flush seam strips')


def glazing():
    for s in b.SIDES:
        def front(u,t):return glasshouse(s,mix(-.557,post(1,t),u),t)
        def rear(u,t):return glasshouse(s,mix(post(-1,t),-.561,u),t)
        opening_glass('Door sash',front,(s,0,0),b.glass,lambda t:.034,lambda t:.938,.034,.913,.055,.091)
        opening_glass('Quarter light frame',rear,(s,0,0),b.privacy,lambda t:.074,
                      lambda t:.764+.04*t,.086,.906,.083,.15)
        recess([glasshouse(s,-.559,t) for t in seq(0,1,12)],(s,0,0))
        b.fixed.mould(b.seal,[front(u,.023) for u in seq(.017,.954,12)],.0055,6)
        b.group('Door sash · outer belt strip')
    for d in b.SIDES:
        opening_glass('Windshield' if d>0 else 'Tailgate frame',lambda u,t:screen(d,2*u-1,t),
                      (0,.61 if d>0 else .19,d),b.glass if d>0 else b.privacy,
                      lambda v:.036 if d>0 else .083,lambda v:.964 if d>0 else .917,
                      .031 if d>0 else .087,.955 if d>0 else .899,.041,.087)
    roof()
    for s in b.SIDES:
        pts=[screen(1,s*u,0) for u in seq(0,1,16)]
        rim=[(x,hood_y(x,.803-.318*x*x)-.004,.803-.318*x*x) for x,_,_ in pts]
        panel('Scuttle vents',b.seal,[rim,pts,[(x,y-.043,z-.022) for x,y,z in pts]],(0,1,0))
        panel('Wing · cowl end',b.enamel,[[rim[-2],rim[-1],side(s,.653,1.038)],
              [pts[-2],pts[-1],side(s,.625,1.052)]],(0,1,0))
        ys=[.922,.926,.934,.954,.979,1.029,1.046,BELT]
        rows=[[side(s,z,y) for z in seq(-.643,mix(-1.542,C,(y-.922)/.132),10)] for y in ys]
        panel('Quarter · C pillar root',b.enamel,rows,(s,0,0))
        guide.surface(b.enamel,rows)


def endcap():
    for s in b.SIDES:
        ys=[.606,.618,.678,.743,.782,.86,.92,.932,.96,1.014,1.044,BELT]
        rows=[[trim.back(s*x,y,0) for x in seq(0,.554,8)] for y in ys]
        panel('Side hinged · tailgate skin',b.enamel,rows,(0,0,-1),wall=.014,lip=.0015)
        guide.surface(b.enamel,rows)
        recess([trim.back(s*.556,y,0) for y in ys],(0,0,-1))
        corner=[]
        for y in ys:
            z=mix(-1.542,C,max(0,(y-.922)/.132))
            corner.append([trim.back(s*x,y,0) for x in (.558,.592,.633)]+
                          [(s*.664,y,-1.554),side(s,z,y)])
        panel('Quarter · lamp bed',b.enamel,corner,(0,0,-1))
        guide.surface(b.enamel,corner)
    recess([trim.back(x,.604,0) for x in seq(-.555,.555,15)],(0,0,-1))
    b.group('Gate · return')
    panel('Cabin · floor',b.void,[[(x,.405,z) for x in (-.681,.681)] for z in (-.718,.73)],(0,1,0))


def bumper(s,d,seam):
    # Centre insert, wraparound corner, then the wheel opening. The last
    # stations follow the end of the stamping right to its folded lip.
    front=d>0
    a=.337 if front else .518
    h=.686 if front else .602
    y0=.432 if front else .383
    shape=rect(0,(h+y0)/2,2*a,h-y0,.012,3)
    form=trim.front_bar if front else trim.rear_bar
    if s==1:
        if b.stage<3:trim.pad(b.clad,shape,form,.09,.005)
        else:trim.insert(front,shape,form)
    def row(k):
        q=max(0,1-k/.15)**2
        y=mix(y0,h,k)
        yy=mix(.41 if front else .383,.718 if front else .674,k)
        edge=arch_edge(d,yy)
        # Tight rolled corners. Centre grille and the fog recess remain flat.
        line=([(a-.004,1.661,0),(a+.004,1.677,0),(.35,1.679,0),(.405,1.677,0),
               (.418,1.674,0),(.432,1.65738,0),(.438,1.65636,0),(.556,1.6363,0),
               (.65,1.62032,0),(.675,1.6159,.57),(.699,1.599,.91),(.715,1.569,1)]
              if front else
              [(a-.005,1.658,0),(.523,1.679,0),(.54,1.681,.16),(.602,1.677,.51),
               (.666,1.66,.86),(.694,1.645,.96),(.712,1.625,1),(.721,1.604,1)])
        out=[(s*(x-.018*q*t),mix(y,yy,t),d*(z-.033*q-.008*max(0,12*k-11)**2)) for x,z,t in line]
        for x,r,z in reversed(seam):
            f=(abs(z)-abs(seam[0][2]))/(abs(seam[-1][2])-abs(seam[0][2]))
            zz=mix(edge,1.551 if front else 1.586,f)
            side_x=.714 if front else .722
            # Wheel-side return to the pressed lip, with a continuous
            # tangent on the flat cheek at shallow viewing angles.
            xx=mix(side_x+.013*(1-f),abs(x),k*k)
            out.append((s*(xx-.017*q),yy+k*(r-seam[0][1]-.004),d*zz))
        return out
    strips=[row(k) for k in (0,.055,.16,.3,.45,.6,.77,.9,.98,1)]
    guide.surface(b.enamel,strips)
    f=b.fixed
    if front and b.stage==3:
        f.surface(b.clad,[r[:7] for r in strips])
        f.surface(b.clad,[r[8:] for r in strips])
        for band in (strips[:3],strips[7:]):f.surface(b.clad,[r[6:9] for r in band])
        aperture=strips[2][6:8]+[r[8] for r in strips[2:7]]+strips[7][8:6:-1]+[r[6] for r in strips[7:2:-1]]
        trim.fog(s,aperture)
    else:f.surface(b.clad,strips)
    for i in (0,-1):
        p=strips[i][:-len(seam)]
        f.surface(b.clad if i else b.bumper,[p,[(x*.96,y+(.016 if i==0 else -.002),z-d*(.019 if i==0 else .049)) for x,y,z in p]])
    f.surface(b.clad,[[r[-1] for r in strips],[(s*.683,r[-1][1],r[-1][2]) for r in strips]])
    recess([(x,y-.002,z) for x,y,z in seam[1:]],(s,0,0),half=.004,depth=.009)
    if front:
        # Ruled saddle from the lower perimeter of the indicator down
        # to the moulded bumper. Never cover the clear part of the lens.
        lip=[(.384,.685),(.55,.685),(.59,.688),(.616,.696),
             (.647,.709),(.674,.725),(.692,.735),(.7,.74)]
        pad=[]
        for t in (0,.09,.7,.96,1):
            row=[]
            for x,y in lip:
                fx,fy,fz=trim.face(x,y,-.002)
                by,bz=section([(.384,.682,1.654),(.556,.682,1.623),(.65,.682,1.61),
                               (.675,.695,1.6),(.7,.711,1.58)],x)
                row.append((s*x,mix(fy,by,t),mix(fz,bz,t)))
            pad.append(row)
        f.surface(b.clad,pad)
    else:
        f.surface(b.clad,[[(s*x,y,-z) for x,y,z in r] for r in [
            [(.505,.596,1.58),(.552,.6,1.567),(.61,.623,1.562),(.661,.657,1.543),(.699,.672,1.539)],
            [(.505,.6,1.634),(.552,.607,1.631),(.61,.628,1.621),(.661,.66,1.611),(.711,.672,1.566)],
            [(.505,.595,1.666),(.552,.611,1.667),(.61,.637,1.659),(.661,.66,1.645),(.714,.669,1.588)]]])
    b.group('Bumper · corner moulding')


def init():
    b.J=False
    b.key='pajero-h58a'
    b.stage=int(os.getenv('COACH_PASS','3'))
    b.F,b.B,b.W,b.H,b.R=1.641,-1.6,.704,1.635,.3305
    b.axles=[(1.145,.635),(-1.135,.635)]
    b.archY,b.archW,b.trim=.767,.398,LIP
    b.tail=(-.081,.84,-1.699)
    b.bpy.ops.wm.read_factory_settings(use_empty=True)
    b.bpy.context.preferences.filepaths.save_version=0
    b.bpy.context.scene['wheelRadius']=b.R
    b.palette()
    b.spare_mat=b.finish('Rear spare','171b20',.8)
    b.fixed=b.Parts()


def buck():
    f=b.fixed
    for s in b.SIDES:
        for z,tr in b.axles:
            f.spin(b.tyre,(s*tr,b.R,z),(s,0,0),[(.30,-.0875),(b.R,-.067),(b.R,.067),(.30,.0875)],48,True)
        for path,form in [(trim.light_outline(s),trim.face),(rect(s*.632,.915,.137,.301,.02),trim.back)]:
            f.surface(b.satin,[[form(x,y,t) for x,y in path] for t in (-.116,.001)],True,True)
        f.surface(b.enamel,[[(s*(.786+x),y,z) for x,y in rect(0,1.18,.185,.135,.03)] for z in (.37,.46)],True,True)
    f.surface(b.grille,[[trim.face(x,y,t) for x,y in rect(0,.781,.769,.183,.005)] for t in (-.074,.003)],True,True)
    f.spin(b.clad,b.tail,(0,0,-1),[(.314,-.095),(.331,-.058),(.331,.064),(.317,.097),(.19,.104)],56,True)
    b.group('Design buck')


def build():
    global guide
    init()
    guide=b.Parts()
    for s in b.SIDES:
        doors(s)
        for d in b.SIDES:bumper(s,d,arch(s,d))
    hood()
    glazing()
    endcap()
    if b.stage<3:buck()
    else:details()
    b.master=guide.finish('H58A · uncut sections')
    trim.organise()
    ctx=b.bpy.context
    guides=b.bpy.data.collections.new('Design guides · excluded')
    ctx.scene.collection.children.link(guides)
    guides.objects.link(b.master)
    ctx.collection.objects.unlink(b.master)
    ctx.view_layer.layer_collection.children[guides.name].exclude=True
    ctx.view_layer.update()
    print('TRIS',sum(len(p.vertices)-2 for o in ctx.view_layer.objects for p in o.data.polygons),flush=True)
    name=b.key if b.stage>=3 else f'{b.key}-p{b.stage}'
    ctx.preferences.filepaths.file_preview_type='NONE'
    b.bpy.ops.wm.save_as_mainfile(filepath=str(b.OUT/(name+'.blend')),compress=True)
    if b.stage<3 or os.getenv('COACH_DRAFT'):
        b.bpy.ops.export_scene.gltf(filepath=str(b.OUT/(name+'.glb')),export_format='GLB',
            export_extras=True,export_yup=True,use_visible=True)


def lamps():
    """Stacked three-cell tail lamp. Lens moulding turns onto the rear wing."""
    for s in b.SIDES:
        f=b.fixed
        def p(u,v,h):
            x,z,nx,nz=section([(0,.559,1.576,.03,1),(.29,.621,1.572,.11,1),
                (.51,.66,1.562,.34,.92),(.65,.686,1.549,.65,.76),(.75,.699,1.529,.9,.42),
                (.86,.706,1.5,.98,.18),(1,.709,1.462,1,.04)],u)
            taper=.012*max(0,(v-.55)/.45)**2+.013*max(0,1-v*4)**2
            return s*(x+(h-taper)*nx),.766+.298*v,-z-(h-taper)*nz
        path=b.rounded_loop(0,1,0,1,.085,.075,10,6,3)
        f.surface(b.seal,[[p(u,v,t) for u,v in path] for t in (-.032,.006,.009)],True)
        us=[0,.075,.15,.23,.31,.39,.45,.51,.59,.65,.7,.75,.86,.95,1]
        f.surface(b.seal,[[p(u,v,.007) for u in us] for v in seq(.01,.99,6)])
        for k,(lo,hi) in enumerate(((.02,.472),(.487,.642),(.66,.977))):
            colour=b.stop if k==0 else b.chrome
            channels=[.024+.95*u for u in us]
            f.surface(colour,[[p(u,v,.01) for u in channels] for v in seq(lo,hi,4)])
            for v in seq(lo+.034,hi-.032,6 if k==0 else 4):
                f.surface(colour if k!=1 else b.satin,[[p(u,v+j,t) for u in channels]
                          for j,t in [(-.013,.011),(.003,.017),(.012,.012)]])
            for u in seq(.09,.91,9):
                f.mould(colour,[p(u,v,.017) for v in seq(lo+.017,hi-.018,4)],.00125,4)
            if k!=1:
                f.spin(b.stop if k==0 else b.chrome,p(.38,(lo+hi)/2,.019),(s*.23,0,-1),
                       [(.039 if k==0 else .03,-.008),(.023,.002),(.016,-.005)],18)
                f.spin(b.stop if k==0 else b.amber,p(.38,(lo+hi)/2,.018),(s*.23,0,-1),
                       [(.014,-.002),(.013,.003),(.008,.006)],14,True)
            f.surface(b.red if k==0 else b.lens,[[p(u,v,.024+.015*u*(1-u)) for u in channels]
                    for v in seq(lo,hi,4)])
        for u in (.025,.966):
            f.mould(b.red,[p(u,v,.018) for v in seq(.06,.94,9)],.004,6)
        for v in (.022,.479,.651,.975):
            f.mould(b.red,[p(u,v,.018) for u in us[1:-1]],.004,5)
        b.group('Lamp · stacked ruby and clear cells')


def intercooler():
    f=b.fixed
    rows=[]
    for z,h,w in [(1.189,.043,.115),(1.18,.047,.118),(1.147,.044,.123),
                  (1.041,.032,.136),(.914,.014,.134),(.84,.002,.122),(.831,-.002,.121)]:
        rows.append([(w*u,hood_y(w*u,z)+h*v,z) for u,v in
            [(-1.51,-.08),(-1.35,.04),(-1.21,.49),(-1.12,.81),(-1,.963),(-.83,1),
             (0,1),(.83,1),(1,.963),(1.12,.81),(1.21,.49),(1.35,.04),(1.51,-.08)]])
    panel('Nose · intercooler duct',b.enamel,rows,(0,1,0),wall=.004,lip=.0015)
    y=hood_y(0,1.189)
    trim.pad(b.void,rect(0,y+.018,.244,.04,.016,3),lambda x,y,t:(x,y,1.186+t),.08)
    for x in seq(-.097,.097,8):f.bar(b.grille,(x,y+.003,1.187),(x,y+.034,1.187),.0014,4)
    b.group('Nose · turbo intake')


def hardware(s):
    f=b.fixed
    def outer(z,y,t):return side(s,z,y,t+.003)
    trim.pad(b.seal,rect(-.411,.955,.151,.047,.018,3),outer,.015)
    trim.pad(b.enamel,rect(-.411,.963,.145,.035,.015,3),lambda z,y,t:outer(z,y,t+.011),.015,.003)
    f.spin(b.chrome,outer(-.457,.881,0),(s,0,0),[(.014,-.009),(.014,.004)],14,True)
    f.spin(b.grille,outer(-.457,.881,.004),(s,0,0),[(.009,-.002),(.008,.002)],12,True)
    for m,t,r in [(b.seal,0,.033),(b.amber,.004,.03)]:
        trim.pad(m,b.oval(.707,.847,r,r*.733,16),lambda z,y,d:outer(z,y,d+t),.012)
    trim.pad(b.bumper,rect(s*.612,.31,.215,.302,.023,3),
        lambda x,y,d:(x,y,-1.558-d+(y-.385)*.128),.016,.004)
    if s<0:
        rim=b.rounded_loop(-1.108,-.926,.895,1.043,.014,.014,4,8,4)
        f.mould(b.seal,[side(s,z,y,.002) for z,y in rim],.0021,5,True)
        panel('Quarter · fuel door',b.enamel,[[side(s,z,y,.0024) for z in seq(-1.104,-.93,6)]
              for y in (.9,.918,.926,.934,.954,.979,1.006,1.029,1.038)],(s,0,0))
        f.mould(b.bumper,[(-.527,1.59,.138),(-.537,1.603,.106),(-.53,1.619,.07)],.007,7)
    else:
        f.spin(b.seal,(.613,.947,1.333),b.UP,[(.039,-.021),(.041,.009)],16,True)
        f.spin(b.enamel,(.613,.954,1.333),b.UP,[(.041,0),(.022,.048),(.021,.088)],16,True)
        f.surface(b.enamel,[[(.65+u,1.064+v,1.333+d) for u,v in b.oval(0,0,.068*k,.049*k,18)]
            for k,d in [(.94,-.028),(1,-.017),(.94,.01),(.65,.034),(.28,.044)]],True,True)
        trim.pad(b.mirror,b.oval(.65,1.064,.061,.041,18),lambda x,y,d:(x,y,1.302-d))
    # Door mirror, folded triangular plinth and black glass carrier.
    trim.pad(b.seal,[(.353,1.056),(.569,1.056),(.456,1.193),(.421,1.154)],
        lambda z,y,t:(s*(.681+t-(y-1.08)*.088),y,z),.032)
    f.bar(b.seal,(s*.665,1.082,.429),(s*.738,1.124,.421),.023,10,.019)
    def housing(k,h):
        return [(s*(.786+x),1.196+y-.09*x,.455+h-.24*x) for x,y in rect(0,0,.185*k,.149*k,.026*k)]
    f.surface(b.enamel,[housing(k,h) for k,h in [(1,-.022),(1,-.011),(.971,.019),(.855,.041),(.58,.051),(.14,.056)]],True,True)
    f.surface(b.seal,[housing(k,h) for k,h in [(.997,-.022),(.997,-.03),(.93,-.033),(.881,-.029)]],True)
    f.surface(b.mirror,[housing(.91,-.028),housing(.58,-.032)],True,True)
    b.group('Hardware · mirrors, catches and side repeaters')


def wipers():
    f=b.fixed
    # Viewed from the front the driver is at X < 0. Both arms park
    # towards vehicle left. Use the windshield curvature at each sample.
    for u,a,width in ((-.747,-.349,.402),(.045,.449,.345)):
        def foot(t):
            x,y,z=screen(1,a+t*width,.123+.023*t)
            return x,y+.004,z+.008
        pivot=screen(1,u,.027)
        f.bar(b.seal,pivot,foot(-.38),.006,6,.0045)
        f.bar(b.steel,foot(-.38),foot(.018),.0037,6)
        f.mould(b.seal,[foot(t) for t in seq(-1,1,9)],.0052,6)
    b.group('Scuttle vents · RHD tandem arms')


def cabin():
    f=b.fixed
    # Dashboard and binnacle. Gauges look back towards the driver's seat.
    section=[(.371,.814),(.36,.899),(.395,.968),(.478,1.014),(.683,1.032),
             (.728,1.009),(.678,.826),(.59,.72),(.426,.737)]
    f.surface(b.leather,[[(x,y-.041*x*x,z+.093*x*x) for z,y in section] for x in seq(-.64,.64,10)],True,True)
    x=-.327
    f.surface(b.leather,[[(x+u,.999+v,z) for u,v in b.oval(0,0,.203*k,.106*k,22)]
                            for z,k in [(.382,1),(.403,1.02),(.492,.96),(.559,.66)]],True,True)
    for dx,r in ((-.108,.037),(0,.061),(.108,.037)):
        p=(x+dx,1.015,.379)
        f.spin(b.satin,p,(0,0,-1),[(r,-.002),(r,.005),(.9*r,.006)],18)
        f.spin(b.void,p,(0,0,-1),[(r*.9,.001),(r*.9,.004)],18,True)
        f.bar(b.scarlet,p,(x+dx-.53*r,1.003,.37),.0025,4)
    for x in (-.547,-.073,.073,.547):
        p=(x,.951,.377+.072*x*x)
        f.spin(b.rim,p,(0,0,-1),[(.044,-.019),(.044,.014),(.039,.015)],16)
        f.spin(b.void,p,(0,0,-1),[(.039,.008),(.039,.01)],16,True)
    # Column, 3-spoke wheel and the gear selector
    p=(-.322,1.043,.267)
    f.bar(b.leather,(-.322,.94,.442),p,.038,12)
    f.hoop(b.leather,p,(0,.38,-1),.162,.0135,40,8)
    f.spin(b.leather,p,(0,.38,-1),[(.068,-.021),(.074,.006),(.062,.029)],20,True)
    for a in (0,pi,1.5*pi):
        f.bar(b.leather,p,(p[0]+.155*cos(a),p[1]+.145*sin(a),p[2]+.055*sin(a)),.028,8,.014)
    f.bar(b.leather,(0,.48,.235),(0,.738,.181),.028,10,.019)
    for s in b.SIDES:
        for i in (0,1):
            x=s*(.315 if i==0 else .301)
            z=-.144-.481*i
            h=.573+.112*i
            f.surface(b.cloth,[[(x+u,h+v,z+d) for u,v in rect(0,0,.46,.106,.045,3)]
                              for d in (-.105,.18,.38)],True,True)
            def cushion(y,w,d,r,offset):
                return [(x+u,h+y,z+v+offset) for u,v in rect(0,0,w,d,r,3)]
            f.surface(b.cloth,[cushion(*r) for r in [(0,.424,.132,.052,0),(.138,.456,.147,.06,-.033),
                (.349,.43,.134,.052,-.079),(.466,.393,.111,.051,-.101),(.518,.322,.091,.042,-.119)]],True,True)
            for dx in (-.061,.061):f.bar(b.steel,(x+dx,h+.5,z-.12),(x+dx,h+.586,z-.12),.0065,6)
            f.surface(b.cloth,[cushion(*r) for r in [(.55,.186,.088,.038,-.12),(.57,.216,.107,.051,-.12),
                (.686,.222,.102,.049,-.123),(.705,.19,.09,.04,-.125)]],True,True)
        f.surface(b.leather,[[(s*x,max(y,.789) if z<-.71 else y,z) for x,y in [(.648,.519),(.632,.96),(.641,1.032),(.652,1.031),(.651,.531)]]
                            for z in (-1.432,-.751,-.712,-.561,.61)],True,True)
    trim.pad(b.seal,rect(0,1.471,.206,.055,.012,3),lambda x,y,t:(x,y,.247-t),.021)
    f.bar(b.leather,(0,1.467,.256),(0,1.589,.187),.009)
    b.group('Cabin · Japanese instruments and two rows')


def details():
    trim.nose()
    intercooler()
    b.frame()
    b.group('Chassis · exhaust and crossmembers')
    for s in b.SIDES:
        hardware(s)
        for z,track in b.axles:b.rolling(z,track,s)
    lamps()
    trim.gate()
    wipers()
    cabin()
