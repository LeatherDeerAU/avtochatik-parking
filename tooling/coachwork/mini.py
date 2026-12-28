"""Mitsubishi Pajero Mini H58A, 2009 White Pearl Select (Japan).

Coordinates in metres. The hub jig is shared by the low resolution buck,
the finished car, animation and tyre clearance checks.
"""
from math import cos,sin,tau,sqrt
import studio as b

FRONT,REAR=1.6975,-1.6975


def face(x,y,t):
    return x,y,b.F-.102*x*x+t


def back(x,y,t):
    return x,y,b.B+.1*x*x-t


def light_outline(s):
    return [(s*x,y) for x,y in [
        (.392,.872),(.649,.872),(.67,.861),(.683,.835),(.686,.752),
        (.665,.733),(.607,.696),(.575,.689),(.386,.689),(.377,.697)]]


def volumes():
    f=b.fixed
    for s in b.SIDES:
        for path,form in [(light_outline(s),face),(b.rect(s*.638,.915,.137,.301,.02),back)]:
            f.surface(b.satin,[[form(x,y,t) for x,y in path] for t in (-.123,.001)],True,True)
        f.surface(b.enamel,[[(s*(.78+x),y,z) for x,y in b.rect(0,1.18,.181,.151,.034)] for z in (.37,.46)],True,True)
    f.surface(b.grille,[[face(x,y,t) for x,y in b.rect(0,.781,.769,.183,.005)] for t in (-.074,.003)],True,True)
    for front in (True,False):valance(front,True)
    f.spin(b.clad,b.tail,(0,0,-1),[(.314,-.095),(.331,-.058),(.331,.064),(.317,.097),(.19,.104)],56,True)


def pad(m,path,form,t=.01,lip=.002):
    b.pressing(b.fixed,m,path,form,t,lip)


def front_bar(x,y,t):
    return x,y,1.681-.07*x*x+t


def rear_bar(x,y,t):
    return x,y,REAR+.056*x*x-t


def valance(front,rough=False):
    f=b.fixed
    d=1 if front else -1
    form=front_bar if front else rear_bar
    # The centre has a square-cut return into the two wing mouldings.
    a=.337 if front else .518
    h=.686 if front else .603
    y0=.433 if front else .386
    shape=b.rect(0,(h+y0)/2,2*a,h-y0,.017,3)
    if rough:pad(b.clad,shape,form,.128,.01)
    else:insert(front,shape,form)
    f=b.fixed
    for s in b.SIDES:
        y1=.746 if front else .685
        base=.385 if front else .406
        start=.426 if front else .39
        z0=1.592 if front else 1.611
        end=1.412 if front else 1.47
        # Horizontal sections run from the centre pad over the cheek,
        # turning inward to meet the tyre at the wheelhouse return.
        def section(k):
            dz=.038*(1-min(1,k*4))**2+.012*max(0,k*10-9)**2
            edge=end+(.135 if front else .081)*(1-k**(2.4 if front else 2))
            z=abs(form(a,0,0)[2])
            profile=[(a-.014,z-.062,0),(a-.009,z-.012,0),(a,z+.001,0),
                     (a+.014,z+.005,0),(a+.077 if front else a+.022,z+.005,0),
                     (.428 if front else .55,z-.012,0),(.446 if front else .573,z-.018,.04),
                     (.602,z-.043,.11),(.659,z-.062,.58),(.695,z0+.005,.9),
                     (.718,z0-.023,1),(.728,z0-.05,1),(.731,.42*(z0-.05)+.58*edge,1),
                     (.731,edge,1),(.718,edge-.005,1),(.68,edge+.004,1)]
            for j,(x,z,t) in enumerate(profile):
                y=start+(base-start)*t+(h+(y1-h)*t-start-(base-start)*t)*k
                if k==0:y+=.005
                yield s*(x-.027*max(0,1-k*4)**2*t),y,d*(z-dz*(1 if j<12 else 0))
        strips=[list(section(k)) for k in (0,.075,.16,.29,.45,.61,.77,.9,.964,1)]
        if not front:
            # Painted saddle bridging the centre recess to the lamp plinth.
            f.surface(b.clad,[[(s*x,y,-z) for x,y,z in row] for row in [
                [(.475,.583,1.58),(.529,.588,1.579),(.591,.597,1.561),(.654,.633,1.528),(.709,.677,1.486)],
                [(.475,.601,1.62),(.529,.601,1.613),(.591,.61,1.596),(.654,.643,1.566),(.713,.68,1.542)],
                [(.475,.601,1.65),(.529,.601,1.661),(.591,.611,1.64),(.654,.644,1.602),(.711,.679,1.56)],
                [(.475,.567,1.65),(.529,.566,1.662),(.591,.57,1.64),(.654,.608,1.602),(.711,.646,1.56)]]])
        if not rough and front:
            f.surface(b.clad,[row[:7] for row in strips])
            f.surface(b.clad,[row[8:] for row in strips])
            for band in (strips[:3],strips[7:]):f.surface(b.clad,[row[6:9] for row in band])
            aperture=strips[2][6:8]+[row[8] for row in strips[2:7]]+strips[7][8:6:-1]+[row[6] for row in strips[7:2:-1]]
            fog(s,aperture)
        else:f.surface(b.clad,strips)
        for rim in (strips[-1],strips[0]):
            far=[(x,y,d*(abs(z)-(.056 if i<11 else .012))) for i,(x,y,z) in enumerate(rim)]
            f.surface(b.clad,[rim[:12],far[:12]])
            f.surface(b.void,[rim[11:],far[11:]])
        f.surface(b.void,[[(s*x,p[1],p[2]-d*.005) for x in (.384,.633,.704)] for p in (row[-1] for row in strips)])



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
    for r,t in ((.079,0),(.068,-.002),(.064,-.007),(.057,-.028),(.053,-.031)):
        rings.append([pos(.558+r*x,.574+r*y,t) for x,y in ring])
    f.surface(b.clad,rings,True)
    p=pos(.558,.574,-.027)
    f.spin(b.chrome,p,(0,0,1),[(.053,-.012),(.054,-.005),(.048,.002)],32)
    b.beam(lambda x,y,t:(p[0]+x,p[1]+y,p[2]+t),0,0,.048)


def insert(front,shape,form):
    f=b.fixed
    slots=[b.rect(.29,.466,.37,.135,.015,3)]
    if front:
        slots=[b.rect(0,y,.646,.054,.005,2) for y in (.525,.595)]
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
    ring=[(-.394,.877),(.394,.877),(.385,.69),(.376,.683),(-.376,.683),(-.385,.69)]
    pad(b.seal,ring,lambda x,y,t:face(x,y,t-.019),.073,.004)
    f.surface(b.grille,[[face(x,y,t) for x,y in b.reduced(ring,k)] for k,t in
        [(1,-.037),(1,0),(.978,.001),(.959,-.01),(.952,-.026)]],True)
    for y in (.713,.779,.848):
        for x in b.seq(-.337,.337,12):
            pad(b.grille,b.rect(x,y,.031,.011,.003,1),lambda u,v,t:face(u,v,t-.01),.02,.001)
    for s in b.SIDES:
        for h in (.747,.814):
            f.surface(b.chrome,[[face(s*x,h+dy,t) for x in b.seq(.026,.37,12)]
                       for dy,t in [(-.017,-.022),(-.016,.002),(-.005,.006),(.008,.006),(.015,.002),(.016,-.019)]])
    pad(b.seal,[(0,.86),(-.072,.725),(.072,.725)],lambda x,y,t:face(x,y,t+.012),.035)
    b.crest(lambda x,y,t:face(x,.779+y,t+.019),.965)
    f.surface(b.void,[[face(x,y,-.089) for x in (-.68,.68)] for y in (.675,.891)])
    b.group('Grille · twin chrome blades')
    for s in b.SIDES:
        f=b.fixed
        path=light_outline(s)
        f.surface(b.seal,[[face(x,y,t) for x,y in b.reduced(path,k)] for k,t in
            [(1.025,-.116),(1.026,-.008),(1.015,.001),(.967,.004),(.932,-.013)]],True)
        b.dish(b.chrome,path,face,.068)
        # Faceted multi-reflector, parking light and separate corner indicator.
        cx=s*.525
        for i in range(24):
            def facet(a,r,t):
                return face(cx+cos(a)*r,.78+sin(a)*r,t)
            f.surface(b.chrome if i%3 else b.satin,[[facet((i+k)*tau/24,r,t) for k in (0,.985)]
                for r,t in [(.012,-.058),(.046,-.047),(.065,-.028),(.079,-.006),(.082,-.002)]])
        f.spin(b.grille,face(cx,.78,-.044),(0,0,1),[(.023,.001),(.022,.021),(.015,.021)],20)
        f.spin(b.led,face(cx,.78,-.038),(0,0,1),[(.019,0),(.017,.022),(.008,.033)],20,True)
        f.hoop(b.chrome,face(cx,.78,-.002),(0,0,1),.077,.003,28,5)
        for u,v,r,m in [(.431,.715,.021,b.led),(.634,.8,.026,b.amber)]:
            p=face(s*u,v,-.015)
            f.spin(b.chrome,p,(0,0,1),[(r,-.017),(r,.012),(.009,.001)],16,True)
            f.spin(m,p,(0,0,1),[(r*.58,.004),(.01,.012)],12,True)
        for i in range(-4,5):
            x=.015*i
            h=sqrt(.074**2-x*x)
            f.mould(b.satin,[face(cx+x,.78+j,.003-.03*j*j) for j in b.seq(-h,h,4)],.00125,4)
        for u in (.607,.618,.629,.64,.651,.662):
            f.bar(b.satin,face(s*u,.747,.003),face(s*u,.856,.003),.0025,5)
        b.dome(b.lens,b.reduced(path,.994),face,.011,.004)
        b.group('Lamp · reflector and corner marker '+str(s))


def spoke(w,point,a):
    # The five forged faces are broad at the hub with a fine cut at the lip.
    def site(r,l,d):
        return point(sqrt(r*r+l*l),a+b.atan2(l,r),d)
    section=[]
    for r,l,d in [(.047,.031,.059),(.077,.037,.063),(.139,.028,.074),(.177,.032,.078),(.189,.04,.074)]:
        section.append([site(r,l*k,d+j) for k,j in [(-1,-.034),(1,-.034),(1,-.005),(.85,0),(-.85,0),(-1,-.005)]])
    w.surface(b.rim,section,True,True)



def lamps():
    for s in b.SIDES:
        # Wrap around the rolled quarter, proud of the stamping on both faces.
        def location(u,v,t):
            y=.766+.298*v
            x,_,z=b.at(22-(5.26+2.298*u),b.vr(y))
            return s*(x+(.013+t)*u*u),y,z-(.016+t)*(1-.66*u**3)
        outline=b.rounded_loop(0,1,0,1,.066,.059,10,5,3)
        f=b.fixed
        # A single n-gon across the curved lens would cut through the
        # reflector after triangulation. Follow the corner with ruled rows.
        f.surface(b.seal,[[location(u,v,t) for u,v in outline] for t in (-.039,0)],True)
        f.surface(b.seal,[[location(u,v,0) for u in b.seq(.001,.999,12)] for v in b.seq(.01,.99,8)])
        for k,(lo,hi) in enumerate(((.021,.441),(.46,.625),(.65,.97))):
            red=k==0
            f.surface(b.stop if red else b.chrome,[[location(u,v,.005)
                for u in b.seq(.022,.974,12)] for v in b.seq(lo,hi,4)])
            for v in b.seq(lo+.035,hi-.035,5 if red else 3):
                f.surface(b.stop if red else b.satin,[[location(u,v+j,t) for u in b.seq(.058,.911,8)]
                          for j,t in [(-.01,.005),(.002,.008),(.009,.005)]])
            if k==2:pad(b.amber,b.rect(.54,.809,.238,.078,.031,2),lambda u,v,t:location(u,v,t+.011))
            f.surface(b.red if red else b.lens,[[location(u,v,.016+.014*u*(1-u))
                for u in b.seq(.018,.976,12)] for v in b.seq(lo,hi,4)])
        # Red perimeter remains visible between the two clear sections.
        for u in (.019,.968):
            f.mould(b.red,[location(u,v,.013) for v in b.seq(.06,.94,9)],.004,6)
        for v in (.016,.45,.637,.982):
            f.mould(b.red,[location(u,v,.01) for u in b.seq(.032,.974,9)],.004,5)
        b.group('Lamp · stacked tail combination '+str(s))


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
        return x+u,y+v,z-.1075-d+.069*u*u
    for s in (-1,1):
        path=[(-.314,.061),(-.119,.061),(-.094,.088),(0,.088),(.094,.088),(.119,.061),(.314,.061)]
        # Quad strips instead of a concave triangle fan on this shallow rib.
        def rib(t):
            for u,h in path:
                yield cover(u*(1-t*.073),s*(h+(.135-h)*t),-.0007*abs(u))
        sections=[list(rib(t)) for t in (0,.055,.5,.95,1)]
        f.surface(b.enamel,sections)
        for edge in (sections[0],sections[-1],[r[0] for r in sections],[r[-1] for r in sections]):
            f.surface(b.enamel,[edge,[(u,v,w+.019) for u,v,w in edge]])
    b.crest(lambda u,v,t:(x+u,y+v-.009,z-.1055-t),.756)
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
    f.bar(b.seal,(.21,1.023,-1.62),(.399,1.22,-1.556),.012,8,.007)
    f.mould(b.seal,[(.292+.183*t,1.122+.241*t,-1.574+.087*t) for t in b.seq(0,1,8)],.009,6)
    b.group('Gate · offset handle, badges and wiper')


def fittings(s):
    f=b.fixed
    def side(z,y,t):return s*(b.W+.006+t),y,z
    pad(b.seal,b.rect(-.411,.955,.151,.049,.018,3),side,.017)
    pad(b.enamel,b.rect(-.411,.962,.147,.044,.018,3),lambda z,y,t:side(z,y,t+.013),.026,.005)
    f.spin(b.chrome,side(-.457,.881,0),(s,0,0),[(.016,-.016),(.015,.005)],14,True)
    f.spin(b.grille,side(-.457,.881,.005),(s,0,0),[(.009,-.002),(.008,.002)],12,True)
    for m,t,r in [(b.seal,0,.033),(b.amber,.004,.03)]:
        pad(m,b.oval(.707,.847,r,r*.733,16),lambda z,y,d:side(z,y,d+t),.012)
    pad(b.bumper,b.rect(s*.612,.31,.215,.302,.023,3),
        lambda x,y,d:(x,y,-1.558-d+(y-.385)*.128),.016,.004)
    if s<0:
        rim=b.rect(-1.017,.969,.182,.148,.014,4)
        def flap(z,y,t):return b.side(-1,z,b.vr(y),t+.002)
        f.mould(b.seal,[flap(z,y,0) for z,y in rim],.0021,5,True)
        rows=[[flap(z,y,.0006) for z in b.seq(-1.104,-.93,6)] for y in b.seq(.9,1.038,10)]
        f.surface(b.enamel,rows)
        f.mould(b.bumper,[(-.541,1.57,.246),(-.554,1.585,.22),(-.557,1.6,.164)],.013,7)
    else:
        # Japanese kerb mirror on the left wing above the indicator.
        f.spin(b.seal,(.613,.942,1.333),b.UP,[(.044,-.029),(.047,.009)],16,True)
        f.spin(b.enamel,(.613,.949,1.333),b.UP,[(.045,0),(.027,.058),(.023,.096)],16,True)
        f.surface(b.enamel,[[(.65+u,1.055+v,1.333+d) for u,v in b.oval(0,0,.071*k,.048*k,18)]
            for k,d in [(.94,-.028),(1,-.017),(.94,.01),(.65,.034),(.28,.044)]],True,True)
        pad(b.mirror,b.oval(.65,1.055,.061,.041,18),lambda x,y,d:(x,y,1.302-d))
    pad(b.seal,[(.319,1.058),(.531,1.058),(.449,1.17),(.367,1.132)],
        lambda z,y,t:(s*(.682+t),y,z),.033)
    # Pivot, arm and blade follow the lower scuttle.
    x=s*.291
    p=(x+.149,1.073,.765)
    q=(x,1.119,.701)
    f.bar(b.grille,p,q,.008)
    f.mould(b.seal,[(x+u,1.12-.063*u,.709+.057*u-.108*(x+u)**2) for u in b.seq(-.228,.228,7)],.009,6)


def intercooler():
    f=b.fixed
    # Rounded lip of the turbo duct tapers back into the bonnet skin.
    rows=[]
    for z,base,h,w in [(1.167,.978,.044,.119),(1.151,.979,.049,.121),
                       (1.102,.984,.046,.124),(.981,1.006,.026,.128),
                       (.894,1.022,.009,.114),(.834,1.03,-.007,.106)]:
        rows.append([(u*w,base+v*h,z) for u,v in
            [(-1.55,-.87),(-1.3,0),(-1.12,.69),(-1,.91),(-.83,.995),(0,1),(.83,.995),(1,.91),(1.12,.69),(1.3,0),(1.55,-.87)]])
    f.surface(b.enamel,rows)
    pad(b.void,b.rect(0,.996,.239,.045,.018,3),lambda x,y,t:(x,y,1.166+t),.08)
    for x in b.seq(-.09,.09,7):
        f.bar(b.grille,(x,.981,1.166),(x,1.012,1.166),.002,4)
    for s in b.SIDES:
        f.mould(b.seal,[b.at(7.21*s,v) for v in b.seq(11.9,15.95,21)],.0016,5)
    b.group('Nose · bonnet and intercooler scoop')


def organise():
    b.organise_parts()
    scene=b.bpy.context.scene
    scene['bodyLength']=FRONT-REAR
    scene['spareLength']=FRONT-b.tail[2]+.1075
    scene['frontTrack']=scene['rearTrack']=1.27
    scene['tyreWidth']=.175
    scene['wheelbase']=2.28


def assemble():
    b.group('Glass · seals and window panes')
    nose()
    intercooler()
    b.frame()
    b.group('Chassis · exhaust and crossmembers')
    for s in b.SIDES:
        valance(s>0)
        b.group('Bumper · outer corners '+str(s))
        for z,track in b.axles:
            b.flare(s,z)
            b.group('Liner · '+('F' if z>0 else 'R')+('L' if s>0 else 'R'))
            b.rolling(z,track,s)
    lamps()
    gate()
    b.cabin()
    b.group('Cabin · right hand drive')
    b.hardware()
    b.group('Hardware · mirrors, catches and mud flaps')
