"""JB74 exterior modules. Dimensions are in metres in the game coordinate system."""
from math import atan2, cos, sin, tau, pi, hypot, copysign
import bpy
import studio as b
from studio import rect, oval, seq, reduced, rounded_loop, pressing, SIDES, blend

def group(name):
    if b.fixed.verts:
        obj=b.fixed.finish(name)
        b.fixed=b.Parts()
        return obj

def organise():
    labels=['01  Pressed body','02  Greenhouse','03  Fender flares and sills',
            '04  Nose and grille','05  Front and rear bumpers','06  Lighting',
            '07  Tailgate','08  Cabin','09  Wheels','10  Running gear','11  External fittings']
    bins=[bpy.data.collections.new(n) for n in labels]
    for c in bins:bpy.context.scene.collection.children.link(c)
    keys=[('Cabin',7),('Door sash',1),('Windshield',1),('Quarter light',1),('Glass',1),
          ('Formed wheel arch',2),('Rocker',2),('Liner',2),('Grille',3),('Nose',3),
          ('Bumper',4),('Plate',4),('Skid',4),('Lamp',5),('Spare',6),('Gate',6),
          ('Tail',6),('Side hinged',6),('Chassis',9),('Articulated',9),
          ('Hardware',10),('Scuttle vents',10),('Jimny',6),('SUZUKI',6),('JIMNY',4)]
    for obj in list(bpy.context.view_layer.objects):
        if obj==b.master:continue
        index=next((i for name,i in keys if obj.name.startswith(name)),0)
        if obj.get('wheel') or obj.get('caliperFor'):index=8
        bins[index].objects.link(obj)
        bpy.context.scene.collection.objects.unlink(obj)
    bpy.context.scene['bodyLength']=3.48
    bpy.context.scene['spareLength']=3.625
    bpy.context.scene['frontTrack']=1.395
    bpy.context.scene['rearTrack']=1.405
    bpy.context.scene['tyreWidth']=.195
    bpy.context.scene['sillLift']=0
    bpy.context.scene['wheelbase']=2.25

def alloy(mesh,point,lathe,rubber):
    # The stock 15-inch JC casting splits into five pairs of arms. Open
    # windows between the branches let the disc show at oblique angles.
    for i in range(5):
        phase=tau*i/5
        def blade(points):
            def ring(t):
                return [point(hypot(r,u),phase+atan2(u,r),d+t) for r,u,d in points]
            mesh.surface(b.rim,[ring(-.029),ring(-.004),ring(0)],True,True)
        blade([(.042,-.015,.057),(.063,-.025,.063),(.091,-.036,.073),
               (.113,-.046,.076),(.113,.046,.076),(.091,.036,.073),(.063,.025,.063),(.042,.015,.057)])
        for s in SIDES:
            blade([(.106,s*.01,.075),(.118,s*.015,.078),(.171,s*.034,.078),(.188,s*.036,.075),
                   (.18,s*.078,.075),(.158,s*.071,.078),(.113,s*.046,.076),(.091,s*.036,.073)])
        mesh.surface(b.grille,[[point(r,phase+pi/5+u,d) for u in (-.144,.144)]
                                for r,d in [(.041,.058),(.067,.058),(.084,.061)]])
    lathe(b.chrome,[(.187,.079),(.191,.081),(.193,.08)],40)
    lathe(b.seal,[(.029,.076),(.028,.079),(0,.079)],20)
    # The cast S sits proud of the centre cap.
    profile=[(-.058,.027),(-.009,.063),(.055,.032),(.026,.012),(-.016,.031),(-.022,.025),
             (.058,-.024),(.01,-.065),(-.056,-.032),(-.029,-.011),(.015,-.033),(.021,-.026)]
    pressing(mesh,b.chrome,[(u*.27,v*.27) for u,v in profile],
             lambda u,v,d:point(hypot(v,u),atan2(u,v),.08+d),.003,.0007)
    # Radial sidewall lugs set below the maximum rolling radius.
    for i in range(40):
        a=tau*i/40
        mesh.surface(rubber,[[point(r,a+shift+u*w,d) for u,d in
                    [(-1,x-.006),(-.79,x),(.81,x),(1,x-.006)]]
                    for r,shift,w,x in [(.291,.025,.018,.0972),(.311,.008,.038,.0963),(.329,-.006,.042,.089)]])
    lathe(rubber,[(.223,.092),(.228,.096),(.231,.096)],40)

def grille_mesh(path,form):
    # Crossed diamond lattice sits behind the rolled edges of each slot.
    cx=sum(x for x,y in path)/len(path)
    cy=sum(y for x,y in path)/len(path)
    b.dish(b.void,path,form,.075)
    for i in range(-3,4):
        for j in (-1,0,1):
            x=cx+j*.026
            y=cy+i*.023
            b.fixed.surface(b.grille,[[form(x+u*k,y+v*k,z) for u,v in
                             [(0,-.013),(.014,0),(0,.013),(-.014,0)]]
                             for k,z in [(1,-.032),(.77,-.03)]],True)

def fascia_outline():
    half=[(0,.761),(.304,.761),(.523,.761),(.566,.765),(.679,.798),
          (.696,.808),(.707,.826),(.71,.846),(.71,.967),(.707,.984),
          (.695,.998),(.674,1.005),(.607,1.006),(.326,1.006),(0,1.006)]
    return half+[(-x,y) for x,y in half[-2:0:-1]]

def nose():
    def form(x,y,t):
        u=abs(x)/.723
        return x,y,b.F+t-.021*u*u-.017*u**14-.002*((y-.888)/.153)**2
    border=rounded_loop(-.722,.722,.714,1.032,.053,.041,20,6)
    inset=fascia_outline()
    # A full-height body colour return wrapping around a recessed mask.
    b.perforate(b.enamel,border,[inset],lambda x,y,t:form(x,y,t+.002),.021)
    b.fixed.surface(b.enamel,[[form(x,y,-.001) for x,y in border],
        [(copysign(b.W-.007,x) if abs(x)>.65 else x,y,1.463+.061*(1.033-y)) for x,y in border]],True)
    b.fixed.surface(b.void,[[(x,y,b.F-.117) for x in (-.681,.681)] for y in (.71,1.03)])
    b.fixed.surface(b.seal,[[form(x,h,-.003) for x in seq(-.684,.684,28)] for h in (1.031,1.039)])
    for s in SIDES:
        rows=[]
        for y in seq(.715,1.032,12):
            p=b.at(7.65*s,b.vr(y))
            edge=form(s*.722,y,-.006)
            rows.append([p,(s*(b.W-.010),y,p[2]+.016),
                         (s*(b.W-.012),y,edge[2]-.017),edge])
        b.fixed.surface(b.enamel,rows)
    group('Nose · painted lamp surround')
    def insert(x,y,t):return form(x,y,t+.004)
    b.fixed.surface(b.seal,[[insert(x,y,d) for x,y in reduced(inset,k)] for d,k in [(-.02,1.014),(0,1.006),(0,.984)]],True)
    slots=[rect(i*.144,.888,.102,.179,.023,4) for i in (-2,-1,0,1,2)]
    eyes=[oval(s*.477,.892,.108,.108,48) for s in SIDES]
    turns=[oval(s*.624,.951,.038,.038,28) for s in SIDES]
    b.perforate(b.bumper,inset,slots+eyes+turns,insert,.04)
    for slot in slots:
        grille_mesh(slot,insert)
        b.fixed.mould(b.grille,[insert(x,y,.002) for x,y in slot],.0042,5,True)
    pressing(b.fixed,b.seal,rect(0,.888,.112,.129,.025,3),lambda x,y,d:insert(x,y,d+.004),.027)
    b.crest(lambda x,y,t:insert(x,y+.888,t+.022),1.04)
    group('Grille · five recessed diamond vents')
    for s in SIDES:
        b.beam(insert,s*.477,.892,.107,detail=True)
        b.beam(insert,s*.624,.951,.038,True)
        centre=insert(s*.624,.951,.002)
        b.fixed.spin(b.amber,centre,(0,0,1),[(.033,.002),(.028,.009),(.017,.014),(0,.015)],24)
        for j in (-2,-1,0,1,2):
            x=s*.624+j*.009
            b.fixed.bar(b.amber,insert(x,.933,.011),insert(x,.969,.011),.0014,5)
        group('Lamp · projector and indicator '+('L' if s>0 else 'R'))

def lamp(s,path,form):
    b.dish(b.stop,path,form,.041)
    b.fixed.mould(b.seal,[form(x,y,.003) for x,y in path],.009,6,True)
    b.fixed.mould(b.stop,[form(x,y,.008) for x,y in reduced(path,.89)],.009,6,True)
    c=s*.55
    for offset,w,mat,lens in [(-.014,.068,b.amber,b.lens),(.09,.116,b.stop,b.red),(-.092,.085,b.satin,b.lens)]:
        u=c+s*offset
        p=rect(u,.536,w,.071,.013,3)
        pressing(b.fixed,mat,p,lambda x,y,t:form(x,y,t+.002),.016,.005)
        for j in range(6):
            x=u+w*(j-2.5)*.136
            b.fixed.bar(mat,form(x,.497,.004),form(x,.574,.004),.0023,5)
        b.dome(lens,p,form,.007,.004)
    b.dome(b.lens,path,form,.005,.012)

def bumper_shell(front,block=False):
    """Common clay and production contours. Lift the outer wings for approach clearance."""
    d=1 if front else -1
    w=.789
    top=.721 if front else .687
    def form(x,y,t):
        v=abs(x)/w
        depth=.045*v*v+.08*v**8 if front else .032*v*v+.056*v**10
        return x,y,d*(1.71+t-depth-.054*max(0,(top-y)/.37)**3)
    if front:
        half=[(0,.721),(.233,.721),(.453,.721),(.725,.721),(.768,.711),(.785,.691),
              (.789,.661),(.777,.55),(.765,.509),(.749,.491),(.709,.472),(.534,.412),
              (.509,.394),(.5,.368),(.483,.351),(.456,.347),(.283,.347),(0,.347)]
    else:
        half=[(0,.573),(.139,.573),(.203,.594),(.247,.64),(.265,.687),(.665,.687),
              (.746,.687),(.773,.681),(.789,.658),(.784,.554),(.765,.496),
              (.74,.462),(.704,.437),(.652,.423),(.419,.417),(.288,.416),
              (.225,.415),(.212,.419),(.205,.439),(.205,.531),(.198,.549),
              (.18,.554),(0,.554)]
    outer=half+[(-x,y) for x,y in half[-2:0:-1]]
    outer=outer[::-1]
    def wrap(p,f):
        x,y=p
        a=form(x,y,0)
        stop=(1.527-.25*(y-.363)) if front else -1.588+.238*(y-.433)
        return (x*(1+.033*sin(pi*f)),y+(top-y)*.036*f,blend(a,(x,y,stop),f)[2])
    b.fixed.surface(b.bumper,[[wrap(p,t) for p in outer] for t in (0,.09,.28,.61,1)],True)
    if block:
        b.perforate(b.bumper,outer,[],form)
        if front:
            for s in SIDES:
                b.fixed.spin(b.satin,form(s*.616,.593,.008),(0,0,1),[(.054,-.02),(.054,.005)],32,True)
        else:
            for s in SIDES:
                b.fixed.surface(b.satin,[[form(x,y,z) for x,y in rect(s*.55,.536,.339,.121,.022)] for z in (.01,-.02)],True,True)
    return outer,form

def valance(front):
    d=1 if front else -1
    outer,form=bumper_shell(front)
    if front:
        intake=rect(0,.592,.793,.129,.022,4)
        holes=[oval(s*.616,.593,.058,.058,30) for s in SIDES]
        b.perforate(b.bumper,outer,[intake,*holes],form,.063)
        b.radiator(intake,form)
        b.fixed.surface(b.grille,[[form(x,y,t) for x,y in reduced(intake,k)] for k,t in
                           [(1.073,.003),(1.032,.009),(1.002,.007),(.971,-.008)]],True)
        for s in SIDES:
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(holes[(s+1)//2],k)] for k,t in
                       [(1.175,0),(1.105,.007),(1,.008),(.96,-.008)]],True)
        # Recessed fog pockets and stock lower apron. The small folded
        # skid is behind the lip and does not change the approach angle.
        for s in SIDES:
            rim=rect(s*.612,.597,.233,.186,.035,3)
            rim=[(x,y+.062*(abs(x)-.61) if y<.59 else y) for x,y in rim]
            b.fixed.surface(b.grille,[[form(x,y,t) for x,y in reduced(rim,k)]
                              for k,t in [(1.025,-.003),(1,.007),(.93,.01),(.877,.003)]],True)
            path=rect(s*.358,.408,.151,.078,.025,3)
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(path,k)] for k,t in
                             [(1.09,-.007),(1,.01),(.88,.022),(.72,.023),(.05,.022)]],True)
        path=rect(0,.565,1.003,.279,.039,4)
        b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(path,k)] for k,t in
                             [(1.043,-.004),(1.021,.008),(1,.014),(.972,.009),(.96,.0)]],True)
        group('Bumper · front with trapezoidal intake')
        for s in SIDES:b.beam(form,s*.616,.593,.053)
        group('Lamp · recessed fog pair')
        guard=[(.372,.399,.005),(.344,.378,-.012),(.334,.373,-.038),(.337,.369,-.215)]
        b.fixed.surface(b.steel,[[form(x*span,y,t) for x in seq(-1,1,14)] for y,span,t in guard])
        b.fixed.surface(b.void,[[(x,y,z) for x in (-.44,.44)] for y,z in
                    [(.351,1.596),(.337,1.438),(.417,1.38),(.42,1.62)]])
        group('Skid · folded aluminium guard')
    else:
        tails=[rect(s*.55,.536,.344,.123,.023,4) for s in SIDES]
        # The rear plate sits in a genuine opening with a deep plastic return.
        b.perforate(b.bumper,outer,tails,form,.036)
        for s in SIDES:
            # Wrap each corner inboard to the open-bottom number plate pocket.
            b.fixed.surface(b.grille,[[form(x*s,y,t) for x in seq(.226,.618,12)]
                               for y,t in [(.433,.001),(.426,.007),(.417,-.003)]])
            bezel=rect(s*.545,.539,.436,.199,.046,4)
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(bezel,k)]
                                for k,t in [(1.029,-.004),(1,.006),(.953,.012),(.89,.003)]],True)
            pressing(b.fixed,b.grille,rect(s*.275,.482,.121,.137,.018,3),
                     lambda x,y,t:(x,y,-1.74-t),.101,.012)
        group('Bumper · wraparound rear step')
        for s,path in zip(SIDES,tails):
            lamp(s,path,form)
            group('Lamp · triple rear cluster '+('L' if s>0 else 'R'))
    # Japanese-format licence recess, body-centred, with a bright edge.
    py=.485 if front else .462
    pz=1.735 if front else 1.644
    pressing(b.fixed,b.grille,rect(0,py,.385,.186,.013,4),lambda x,y,t:(x,y,d*(pz-.009+t)),.124 if front else .048,.007)
    for x in ((-.177,.177) if front else ()):
        pressing(b.fixed,b.bumper,rect(x,py,.016,.111,.007,3),lambda u,v,t:(u,v,d*(1.74+t)),.046,.003)
    plate=bpy.data.materials.get('Reflective plate') or b.finish('Reflective plate','e2e7e6',.3,.16)
    for mat,width,h,z in [(b.seal,.345,.172,pz-.004),(plate,.332,.163,pz)]:
        pressing(b.fixed,mat,rect(0,py,width,h,.008,3),lambda u,v,t:(u,v,d*(z+t)),.019,.003)
    for x in [-.152,.152]:
        b.fixed.spin(b.steel,(x,py,d*(pz+.001)),(0,0,d),[(.005,-.004),(.005,.002)],8,True)
    b.word('JIMNY',(0,py+.005,d*(pz+.0015)),.231,b.void,not front)
    # Recovery eyes sit behind the bottom edge of the moulded valance.
    for s in SIDES:
        b.fixed.hoop(b.steel,(s*.37,.341 if front else .385,d*1.584),(1,0,0),.038,.009,14,5)
        b.fixed.bar(b.steel,(s*.37,.37 if front else .42,d*1.582),(s*.37,.435,d*1.51),.019,8)
    group('Plate and recess · '+('front' if front else 'rear'))


def scuttle():
    # The louvres follow the curved rear edge of the bonnet.
    def grille(u,v,h):
        x,y,z=b.at(u,v)
        return x,y+.004+h,z
    b.fixed.surface(b.seal,[[grille(u,v,h) for u in seq(-5.4,5.4,40)] for v,h in
                          [(15.91,-.007),(15.945,0),(16.49,.001),(16.52,-.003)]])
    for u in seq(-5.14,5.14,64):
        b.fixed.surface(b.grille,[[grille(u+a,v,h) for v in (15.969,16.33)]
                             for a,h in [(-.042,0),(-.012,.003),(.019,.003),(.042,0)]])
    for x in (-.406,.406):
        b.fixed.spin(b.seal,(x,b.belt+.064,.745),(0,1,0),[(.019,-.034),(.018,.004),(.012,.009)],12,True)
    # Close the A-pillar seams underneath the gap between the hood and cowl.
    for sign in SIDES:
        b.fixed.surface(b.seal,[[tuple(v+o for v,o in zip(b.at(u,t),(0,-.004,0))) for u in seq(4.5*sign,7.8*sign,9)]
                                 for t in (15.64,15.95,16.54,16.95,17.1)])
        b.fixed.mould(b.seal,[b.side(sign,z,b.vr(b.capY+.001),.0008) for z in seq(.59,1.496,16)],.0024,4)
    # Short folded aerial. The steel roof ribs peak at 1720 mm and
    # the pivot sets the 1730 mm height of the domestic JC.
    b.fixed.spin(b.seal,(-.535,1.694,-1.318),(0,1,0),[(.034,-.021),(.034,.009),(.022,.016),(.013,.036)],16,True)
    b.fixed.bar(b.seal,(-.535,1.721,-1.318),(-.535,1.715,-1.034),.006,8,.003)
    group('Scuttle vents, folded aerial and wiper bearings')

def gate():
    # On a rear elevation the right side of the image is negative car X.
    for y in (.749,1.190):
        def tab(x,h,t):return x,h,b.B+.019-t
        pressing(b.fixed,b.bumper,rect(-.594,y,.099,.100,.014,3),tab,.045,.006)
        b.fixed.bar(b.seal,(-.594,y-.035,b.B-.004),(-.594,y+.035,b.B-.004),.014,10)
        for x in (-.637,-.546):
            b.fixed.spin(b.steel,(x,y,b.B+.017),(0,0,-1),[(.006,-.003),(.006,.006)],8,True)
    pressing(b.fixed,b.seal,rect(.457,.951,.166,.096,.025,4),lambda x,y,d:(x,y,b.B-.002-d),.029,.006)
    pressing(b.fixed,b.bumper,rect(.457,.951,.135,.035,.012,3),lambda x,y,d:(x,y,b.B-.023-d),.028,.005)
    b.fixed.spin(b.chrome,(.556,.889,b.B),(0,0,-1),[(.011,-.018),(.011,.005)],10,True)
    b.word('SUZUKI',(.48,.764,b.B-.013),.172,b.grille,True)
    b.word('Jimny',(-.444,.760,b.B-.018),.137,b.grille,True)
    # The door skin ends below the window. Support the full-width spare
    # at the hub, with a circular flange and gussets on the tailgate.
    x,y,z=b.tail
    b.fixed.spin(b.steel,(x,y,b.B),(0,0,-1),[(.151,-.022),(.149,.024),(.085,.062),(.083,.114)],24,True)
    group('Gate · right hinges, latch and carrier')
    b.rolling(0,0,1,True)
    # OE hard centre cover on the full-depth spare.
    b.fixed.spin(b.bumper,b.tail,(0,0,-1),[(.248,.064),(.249,.086),(.239,.096),(.219,.097),(.207,.094),(.202,.091),(.198,.092),(0,.092)],48)
    b.fixed.spin(b.seal,b.tail,(0,0,-1),[(.205,.093),(.199,.094),(.195,.093)],44)
    pressing(b.fixed,b.grille,rect(0,y,.344,.043,.012,4),lambda u,v,t:(u,v,z-.096-t),.009,.003)
    group('Spare · 690 × 195 mm')

def assemble():
    group('Glass · recessed panes and continuous frit')
    nose()
    scuttle()
    b.frame()
    group('Chassis · twin rails and exhaust')
    for s in SIDES:
        valance(s>0)
        for z,track in b.axles:
            b.flare(s,z)
            group('Liner · '+('F' if z>0 else 'R')+('L' if s>0 else 'R'))
            b.rolling(z,track,s)
    gate()
    b.cabin()
    group('Cabin · seats, dash, controls and cards')
    b.hardware()
    group('Hardware · mirrors, fuel door, handles, wipers')
