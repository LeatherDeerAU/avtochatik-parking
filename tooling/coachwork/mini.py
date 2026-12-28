"""Mitsubishi Pajero Mini H58A, 2009 White Pearl Select (Japan).

Coordinates in metres. The hub jig is shared by the low resolution buck,
the finished car, animation and tyre clearance checks.
"""
from math import cos,sin,tau,sqrt
import studio as b

FRONT,REAR=1.6975,-1.6975


def face(x,y,t):
    return x,y,b.F-.112*x*x-.057*(abs(x)/.708)**12+t


def back(x,y,t):
    return x,y,b.B+.1*x*x-t


def light_outline(s):
    return [(s*x,y) for x,y in [
        (.402,.872),(.485,.872),(.58,.872),(.644,.872),(.672,.869),(.688,.861),
        (.695,.84),(.695,.757),(.691,.74),(.674,.73),(.647,.714),(.616,.701),
        (.59,.693),(.555,.690),(.486,.69),(.389,.69),(.381,.695),(.386,.75),(.393,.818)]]


def pad(m,path,form,t=.01,lip=.002):
    b.pressing(b.fixed,m,path,form,t,lip)


def front_bar(x,y,t):
    return x,y,1.681-.07*x*x+t


def rear_bar(x,y,t):
    return x,y,REAR+.056*x*x-t


def fog(s,aperture):
    """Moulded round recess cut through the outer bumper skin."""
    f=b.fixed
    def pos(x,y,d):
        return s*x,y,1.655-.17*(x-.446)+d
    ring=[]
    # Interpolate each opening edge to keep the circular lip round even
    # where only one grille quad borders it.
    aperture=[b.blend(p,q,k/4) for p,q in zip(aperture,aperture[1:]+aperture[:1]) for k in range(4)]
    for x,y,z in aperture:
        dx=abs(x)-.558
        dy=y-.574
        r=sqrt(dx*dx+dy*dy)
        ring.append((dx/r,dy/r))
    rings=[aperture]
    for r,t in ((.081,0),(.072,-.0004),(.068,-.002),(.064,-.006),(.057,-.027),(.053,-.031)):
        rings.append([pos(.558+r*x,.574+r*y,t) for x,y in ring])
    f.surface(b.clad,rings,True)
    p=pos(.558,.574,-.027)
    f.spin(b.chrome,p,(0,0,1),[(.053,-.012),(.054,-.005),(.048,.002)],32)
    b.beam(lambda x,y,t:(p[0]+x,p[1]+y,p[2]+t),0,0,.048)


def insert(front,shape,form):
    f=b.fixed
    slots=[b.rect(.29,.466,.37,.135,.015,3)]
    if front:
        slots=[[(x*(1+.49*(v-.59)),v) for x,v in b.rect(0,y,.65,.051,.006,2)]
               for y in (.519,.591)]
    b.perforate(b.clad,shape,slots,form,.036)
    f.surface(b.clad,[[form(x,y,t) for x,y in b.reduced(shape,k)] for k,t in
        [(1,0),(1.016,-.006),(1.024,-.017),(1.024,-.096)]],True)
    for hole in slots:
        pad(b.void,hole,lambda x,y,t:form(x,y,t-.035),.025,.001)
    if front:
        for x in b.seq(-.29,.29,12):
            f.bar(b.grille,form(x,.492,-.031),form(x,.625,-.031),.005,5)
        for s in b.SIDES:
            f.hoop(b.steel,(s*.387,.37,1.565),(1,0,0),.035,.009,14,5)
            f.bar(b.steel,(s*.387,.40,1.565),(s*.356,.408,1.43),.013)
        # Recessed fairlead and dark folded undertray.
        path=[(-.411,.43),(.411,.43),(.388,.371),(.322,.329),(-.322,.329),(-.388,.371)]
        pad(b.bumper,path,lambda x,y,t:(x,y,1.644+t+(y-.43)*.74-.18*x*x),.186,.009)
        for x in (-.26,-.134,.134,.26):
            pad(b.grille,b.rect(x,.376,.052,.054,.012,2),lambda u,v,t:(u,v,1.648+t+(v-.43)*.74-.18*u*u))
        pad(b.steel,b.rect(0,.387,.165,.04,.016,2),lambda x,y,t:(x,y,1.642+t),.036)
        pad(b.void,b.rect(0,.387,.13,.021,.009,2),lambda x,y,t:(x,y,1.643+t))
    b.group('Bumper · '+('twin intake and fog lamps' if front else 'offset plate pocket'))
    f=b.fixed
    x,y,z=(0,.559,FRONT-.00038) if front else (.291,.446,REAR+.00038)
    d=1 if front else -1
    def plate(x,y,t):return x,y,z+d*t
    pad(b.seal,b.rect(x,y,.345,.178,.009,2),lambda u,v,t:plate(u,v,t-.004),.015)
    pad(b.enamel,b.rect(x,y,.337,.17,.007,2),plate,.007)
    for s in b.SIDES:
        f.spin(b.steel,plate(x+s*.107,y+.065,-.002),(0,0,d),[(.007,0),(.006,.002)],8,True)
    b.word('PAJERO MINI',(x,y-.005,z+.0001*d),.289,b.grille,not front)
    b.group('Plate · '+('front' if front else 'rear'))


def nose():
    f=b.fixed
    ring=[(-.4,.874),(.4,.874),(.381,.69),(.376,.686),(-.376,.686),(-.381,.69)]
    pad(b.seal,ring,lambda x,y,t:face(x,y,t-.019),.073,.004)
    f.surface(b.grille,[[face(x,y,t) for x,y in b.reduced(ring,k)] for k,t in
        [(1,-.037),(1,0),(.978,.001),(.959,-.01),(.952,-.026)]],True)
    for y in (.716,.781,.847):
        for x in b.seq(-.337,.337,12):
            pad(b.grille,b.rect(x,y,.031,.011,.003,1),lambda u,v,t:face(u,v,t-.01),.02,.001)
    for s in b.SIDES:
        for h in (.748,.814):
            f.surface(b.chrome,[[face(s*x,h+dy,t) for x in b.seq(.054,.369,12)]
                       for dy,t in [(-.017,-.022),(-.016,.002),(-.011,.005),(-.003,.006),(-.001,.004),(.002,.006),(.012,.006),(.015,.002),(.016,-.019)]])
    pad(b.void,[(0,.86),(-.078,.721),(.078,.721)],lambda x,y,t:face(x,y,t+.012),.035)
    b.crest(lambda x,y,t:face(x,.779+y,t+.019),.965)
    f.surface(b.void,[[face(x,y,-.089) for x in (-.606,.606)] for y in (.675,.873)])
    b.group('Grille · twin chrome blades')
    for s in b.SIDES:
        f=b.fixed
        path=light_outline(s)
        f.surface(b.seal,[[face(x,y,t) for x,y in b.reduced(path,k)] for k,t in
            [(.812,-.115),(.9,-.036),(.997,-.006),(1.001,.001),(.971,.005),(.934,-.013)]],True)
        b.dish(b.chrome,path,face,.082)
        # Faceted multi-reflector, parking light and separate corner indicator.
        cx=s*.517
        for i in range(24):
            def facet(a,r,t):
                return face(cx+cos(a)*r,.78+sin(a)*r,t)
            f.surface(b.chrome if i%3 else b.satin,[[facet((i+k)*tau/24,r,t) for k in (0,.985)]
                for r,t in [(.012,-.073),(.046,-.061),(.065,-.037),(.079,-.012),(.082,-.002)]])
        f.spin(b.chrome,face(cx,.78,-.044),(0,0,1),[(.018,.001),(.016,.022),(.012,.024)],20)
        f.spin(b.led,face(cx,.78,-.043),(0,0,1),[(.012,0),(.011,.022),(.006,.033)],20,True)
        f.surface(b.chrome,[[face(cx+cos(a)*r,.78+sin(a)*r,t) for a in b.seq(0,tau,40)]
                 for r,t in ((.081,-.009),(.079,.001),(.077,.002),(.075,-.006))])
        for u,v,r,m in [(.422,.721,.026,b.led),(.642,.807,.029,b.amber)]:
            p=face(s*u,v,-.015)
            f.spin(b.chrome,p,(0,0,1),[(r,-.017),(r,.012),(.009,.001)],16,True)
            f.spin(m,p,(0,0,1),[(r*.58,.004),(.01,.012)],12,True)
        for i in range(-4,5):
            x=.015*i
            h=sqrt(.074**2-x*x)
            for k in (-1,1):
                f.mould(b.chrome,[face(cx+x,.78+k*j,-.007-.019*(1-j/h))
                    for j in b.seq((.6 if k<0 else .7)*h,h,4)],.0011,4)
        for u in (.607,.614,.621,.628,.635,.642,.649,.656,.663,.67,.677):
            f.bar(b.chrome,face(s*u,.748,.003),face(s*u,.856,.003),.00175,4)
        for h in (.752,.766,.78,.834,.848):
            f.mould(b.satin,[face(s*u,h,.004) for u in b.seq(.61,.679,5)],.0011,4)
        f.spin(b.chrome,face(s*.422,.721,-.001),(s*.14,0,1),[(.027,-.004),(.027,.005),(.023,.007),(.022,-.007)],20)
        f.spin(b.lens,face(cx,.78,-.012),(s*.12,0,1),[(.046,0),(.04,.005),(.02,.012),(0,.014)],24)
        b.dome(b.lens,b.reduced(path,.994),face,.017,.007)
        b.group('Lamp · reflector and corner marker '+str(s))


def spoke(w,point,a):
    # The five forged faces are broad at the hub with a fine cut at the lip.
    def site(r,l,d):
        return point(sqrt(r*r+l*l),a+b.atan2(l,r),d)
    section=[]
    for r,l,d in [(.047,.03,.063),(.063,.044,.069),(.078,.042,.071),(.118,.031,.073),(.151,.029,.075),(.174,.03,.076),(.187,.035,.075)]:
        section.append([site(r,l*k,d+j) for k,j in [(-1,-.034),(1,-.034),(1,-.005),(.88,-.001),(.78,0),(-.78,0),(-.88,-.001),(-1,-.005)]])
    w.surface(b.rim,section,True,True)
    # Narrow machined facet bordering the cast recess.
    w.surface(b.satin,[[site(r,k*l,d+.0004) for k in (-.68,0,.68)]
        for r,l,d in [(.072,.041,.0705),(.091,.038,.0718),(.145,.029,.0748),(.174,.029,.076)]])



def gate():
    f=b.fixed
    x,y,z=b.tail
    # The covered spare sits to vehicle right. The exposed black bead
    # and carrier are separate from the ribbed, body-colour hard cover.
    axis=(0,0,-1)
    f.spin(b.grille,b.tail,axis,[(.121,-.162),(.125,-.054)],24,True)
    f.spin(b.spare_mat,b.tail,axis,[(.251,-.093),(.31,-.082),(.332,-.051),
           (.332,.049),(.315,.074),(.306,.074)],64,True)
    f.spin(b.enamel,b.tail,axis,[(.327,-.006),(.331,.018),(.33,.062),
           (.326,.079),(.313,.091),(.299,.096),(.248,.099),(.244,.098),
           (.241,.095),(.236,.095),(.233,.099),(.216,.1),(.1,.101),(0,.101)],64)
    def cover(u,v,d):
        return x+u,y+v,z-.1075-d+.097*u*u
    for s in (-1,1):
        path=[(-.312,.057),(-.177,.057),(-.121,.057),(-.092,.079),(0,.079),(.092,.079),(.121,.057),(.177,.057),(.312,.057)]
        # Quad strips instead of a concave triangle fan on this shallow rib.
        def rib(t):
            for u,h in path:
                yield cover(u*(1-t*.073),s*(h+(.124-h)*t),-.0007*abs(u)-.0035*max(0,1-18*min(t,1-t))**2)
        sections=[list(rib(t)) for t in (0,.055,.5,.95,1)]
        f.surface(b.enamel,sections)
        for edge in (sections[0],sections[-1],[r[0] for r in sections],[r[-1] for r in sections]):
            f.surface(b.enamel,[edge,[(u,v,w+.019) for u,v,w in edge]])
    b.crest(lambda u,v,t:(x+u,y+v-.009,z-.1055-t),.821)
    b.group('Spare · pressed pearl case and tyre')
    f=b.fixed
    for h in (.724,1.091):
        pad(b.clad,b.rect(-.556,h,.029,.074,.008,2),lambda u,v,d:back(u,v,d+.012),.028)
    def pull(u,v,d):return back(u,v,d+.013)
    pad(b.seal,b.rect(.349,.879,.162,.065,.019),pull,.031)
    pad(b.enamel,b.rect(.349,.889,.152,.045,.017),lambda u,v,t:pull(u,v,t+.007),.023)
    b.crest(lambda u,v,t:back(.484+u,1.035+v,t+.013),.389)
    b.word('PAJERO MINI',(.384,.988,-1.602),.248,b.steel,True)
    f.spin(b.bumper,(.209,1.022,-1.592),axis,[(.019,-.029),(.018,.031)],14,True)
    f.bar(b.seal,(.21,1.023,-1.62),(.399,1.22,-1.52),.009,8,.005)
    f.mould(b.seal,[(.292+.183*t,1.122+.241*t,-1.562+.083*t) for t in b.seq(0,1,8)],.006,6)
    b.group('Gate · offset handle, badges and wiper')


def organise():
    b.organise_parts()
    scene=b.bpy.context.scene
    scene['bodyLength']=FRONT-REAR
    scene['spareLength']=FRONT-b.tail[2]+.1075
    scene['frontTrack']=scene['rearTrack']=1.27
    scene['tyreWidth']=.175
    scene['wheelbase']=2.28
