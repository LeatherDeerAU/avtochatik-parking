"""JB74 exterior modules. Dimensions are in metres in the game coordinate system."""
from math import atan2, cos, sin, tau, pi, hypot, copysign
import bpy
import studio as b
from studio import rect, oval, seq, reduced, rounded_loop, pressing, SIDES, blend, group

def organise():
    b.organise_parts()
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
        # A continuous fork, including the arched opening between both arms.
        # Shape the narrow machined lip in the plane of the wheel. Scaling
        # a non-convex cross section about its centre would invert the fork.
        half=[(.045,.018),(.064,.022),(.08,.034),(.119,.058),
              (.154,.066),(.174,.071),(.179,.054),(.174,.047),
              (.143,.039),(.12,.020),(.111,.007)]
        path=half+[(r,-u) for r,u in reversed(half)]
        def profile(depth,bevel):
            def at(i):
                r,u=path[i]
                q,v=path[i-1]
                a,h=path[(i+1)%len(path)]
                t=bevel/hypot(a-q,h-v)
                r+=(h-v)*t
                u-=(a-q)*t
                z=.059+.018*min(1,(r-.045)/.062)-.003*max(0,(r-.14)/.04)
                return point(hypot(r,u),phase+atan2(u,r),z+depth)
            return [at(i) for i in range(len(path))]
        rear,lip,face=profile(-.024,0),profile(-.002,0),profile(0,.002)
        mesh.surface(b.grille,[rear,lip],True)
        mesh.surface(b.chrome,[lip,face],True)
        mesh.add(b.rim,face,[tuple(range(len(face)))])
        mesh.add(b.grille,rear,[tuple(reversed(range(len(rear))))])
        # A milled highlight along the outer perimeter of each spoke.
        for j in (0,-1):
            ids=range(1,7) if j==0 else range(len(path)-2,len(path)-8,-1)
            mesh.surface(b.satin,[[face[k] for k in ids],[profile(.0005,.006)[k] for k in ids]])
        mesh.surface(b.grille,[[point(r,phase+pi/5+u,d) for u in (-.144,.144)]
                                for r,d in [(.041,.058),(.067,.058),(.084,.061)]])
    lathe(b.satin,[(.187,.079),(.191,.081),(.193,.08)],40)
    lathe(b.seal,[(.029,.076),(.028,.079),(0,.079)],20)
    # The cast S sits proud of the centre cap.
    profile=[(-.058,.027),(-.009,.063),(.055,.032),(.026,.012),(-.016,.031),(-.022,.025),
             (.058,-.024),(.01,-.065),(-.056,-.032),(-.029,-.011),(.015,-.033),(.021,-.026)]
    pressing(mesh,b.chrome,[(u*.27,v*.27) for u,v in profile],
             lambda u,v,d:point(hypot(v,u),atan2(u,v),.08+d),.003,.0007)
    # Keep the shoulder blocks in silhouette. Moulded lettering, fine ribs
    # and bead rings live on the shared, axle-aligned sidewall normal map.
    for i in range(40):
        a=tau*i/40
        mesh.surface(rubber,[[point(r,a+shift+u*w,d) for u,d in
                    [(-1,x-.006),(0,x),(1,x-.006)]]
                    for r,shift,w,x in [(.294,.025,.022,.0972),(.314,.006,.039,.0963),(.329,-.006,.042,.089)]])

def grille_mesh(path,form):
    # Crossed diamond lattice sits behind the rolled edges of each slot.
    cx=sum(x for x,y in path)/len(path)
    cy=sum(y for x,y in path)/len(path)
    b.dish(b.void,path,form,.075)
    for i in range(-3,4):
        for j in (-1,0,1):
            if abs(cx)<.003 and abs(i)<3:continue  # behind the badge
            x=cx+j*.026
            y=cy+i*.023
            b.fixed.surface(b.grille,[[form(x+u*k,y+v*k,z) for u,v in
                             [(-.009,-.011),(.009,-.011),(.014,0),(.009,.011),(-.009,.011),(-.014,0)]]
                             for k,z in [(1,-.022),(.68,-.019)]],True)

def fascia_outline():
    half=[(0,.761),(.304,.757),(.504,.757),(.566,.766),(.679,.795),
          (.692,.802),(.703,.817),(.705,.836),(.705,.967),(.702,.984),
          (.69,.997),(.674,1.005),(.607,1.006),(.326,1.006),(0,1.006)]
    return half+[(-x,y) for x,y in half[-2:0:-1]]

def nose():
    def form(x,y,t):
        u=abs(x)/.723
        return x,y,b.F+t-.021*u*u-.017*u**14-.002*((y-.888)/.153)**2
    border=rounded_loop(-.722,.722,.714,1.032,.029,.023,20,10)
    inset=fascia_outline()
    # A full-height body colour return wrapping around a recessed mask.
    b.perforate(b.enamel,border,[inset],lambda x,y,t:form(x,y,t+.002),.021)
    # A single closed return to the wing. A second skin 3 mm behind
    # this part used to cast a rectangular shadow onto the painted cheek.
    edge=[form(x,y,.002) for x,y in border]
    turn=[];hem=[]
    for x,y,z in edge:
        a=min(1.,max(0.,(abs(x)-.663)/.059))
        px,h,pz=b.at(copysign(7.65,x),b.vr(y))
        turn.append((x+(px-x)*a*.54,y,z-.009))
        hem.append((x+(px-x)*a,y,z-.047+(pz-z+.047)*a))
    b.fixed.surface(b.enamel,[edge,turn,hem],True)
    b.fixed.surface(b.void,[[(x,y,b.F-.117) for x in (-.681,.681)] for y in (.71,1.03)])
    b.fixed.surface(b.seal,[[form(x,h,-.003) for x in seq(-.684,.684,28)] for h in (1.031,1.039)])
    group('Nose · painted lamp surround')
    def insert(x,y,t):return form(x,y,t+.004)
    b.fixed.surface(b.seal,[[insert(x,y,d) for x,y in reduced(inset,k)] for d,k in [(-.02,1.014),(0,1.006),(0,.984)]],True)
    slots=[rect(i*.144,.888,.103,.188,.018,4) for i in (-2,-1,0,1,2)]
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
    # One clear lens over opaque segmented optics. Overlapping alpha
    # caps flicker when the whole GLB body is batched by material.
    b.dish(b.stop,path,form,.041)
    b.fixed.mould(b.seal,[form(x,y,.002) for x,y in path],.006,5,True)
    b.fixed.mould(b.stop,[form(x,y,.004) for x,y in reduced(path,.87)],.006,5,True)
    c=s*.55
    pressing(b.fixed,b.chrome,rect(c-s*.046,.536,.184,.076,.013,3),
             lambda x,y,t:form(x,y,t+.004),.017,.003)
    ruby=bpy.data.materials.get('Reflector red') or b.finish('Reflector red','a8060c',.16,.22,coat=.55)
    for offset,w,mat in [(-.019,.051,b.amber),(.086,.119,ruby),(-.094,.071,b.satin)]:
        u=c+s*offset
        p=rect(u,.536,w,.058,.009,2)
        pressing(b.fixed,mat,p,lambda x,y,t:form(x,y,t+.006),.008,.002)
        for j in range(7):
            x=u+w*(j-3)*.131
            b.fixed.surface(b.stop if mat==ruby else b.chrome,[[form(x+k,.536+h,t)
                for h in (-.027,.027)] for k,t in [(-.002,.007),(0,.011),(.002,.007)]])
    b.dome(b.lens,path,form,.012,.011)

def bumper_shell(front,block=False):
    """Common clay and production contours. Lift the outer wings for approach clearance."""
    d=1 if front else -1
    w=.779
    top=.705 if front else .687
    def form(x,y,t):
        v=abs(x)/w
        # Front apron steps back outside the central impact beam.
        depth=.035*v*v+.094*v**8 if front else .032*v*v+.056*v**10
        if front:depth+=.018*max(0,min(1,(abs(x)-.458)/.057))
        return x,y,d*(1.71+t-depth-.054*max(0,(top-y)/.37)**3)
    if front:
        half=[(0,.705),(.233,.705),(.443,.705),(.473,.705),(.505,.700),
              (.726,.701),(.759,.694),(.772,.682),(.776,.666),(.763,.525),
              (.748,.50),(.716,.486),(.516,.414),(.489,.392),(.481,.381),
              (.472,.372),(.450,.367),(.316,.367),(0,.367)]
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
    if front:
        # Shadow line under the separate grille cowl, closed at both ends.
        b.fixed.surface(b.seal,[[form(x,y,t) for x in seq(-.733,.733,36)]
                          for y,t in [(.695,-.049),(.712,-.064),(.721,-.105),(.728,-.148)]])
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
        # The outer wings have true through openings. A taper leads into
        # a second fascia 39 mm behind the face and an angled reflector.
        intake=rect(0,.577,.828,.137,.016,3)
        def pocket(s):
            outline=rect(.622,.585,.223,.171,.016,3)
            return [(s*x,y+(.30 if y<.584 else .101)*(x-.61)) for x,y in outline]
        pockets=[pocket(s) for s in SIDES]
        b.perforate(b.bumper,outer,[intake,*pockets],form,.041)
        b.dish(b.void,intake,form,.072)
        b.fixed.surface(b.grille,[[form(x,y,t) for x,y in reduced(intake,k)] for k,t in
                           [(1.025,.001),(1.004,.003),(.967,-.005)]],True)
        # Recessed hexagonal cells in the lower intake.
        for j in range(5):
            for i in range(20):
                if 6<=i<=13 and j<2:continue
                x=(i-9.5+(.21 if j%2 else -.21))*.037
                y=.577+(j-2)*.021
                b.fixed.surface(b.grille,[[form(x+u*k,y+v*k,z) for u,v in
                     [(-.011,-.01),(.011,-.01),(.02,0),(.011,.01),(-.011,.01),(-.02,0)]]
                     for k,z in [(1,-.034),(.74,-.031)]],True)
        def fog(x,y,t):return form(x,y,t-.039)
        for s,rim in zip(SIDES,pockets):
            hole=oval(s*.62,.588,.059,.059,24)
            b.perforate(b.grille,reduced(rim,.931),[hole],fog,.028)
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(rim,k)]
                              for k,t in [(1.078,-.004),(1.047,.003),(1,.004),(.969,-.003)]],True)
            b.fixed.surface(b.seal,[[fog(x,y,t) for x,y in reduced(hole,k)]
                              for k,t in [(1.16,-.002),(1.07,.007),(.97,.006),(.91,-.007)]],True)
            # Faceted centre beam sweeps down into two stamped skids.
            spine=[(.075,.471),(.30,.471),(.351,.469),(.378,.46),(.421,.432),(.457,.402),(.467,.386)]
            b.fixed.surface(b.bumper,[[form(s*x,y+dy*min(1,max(.08,(y-.356)/.074)),t) for x,y in spine]
                 for dy,t in [(.021,-.006),(.014,.007),(.009,.012),(-.001,.013),(-.042,.002),(-.059,-.012)]])
            foot=[(.208,.373),(.217,.399),(.233,.421),(.31,.421),(.325,.406),(.338,.373)]
            b.fixed.surface(b.grille,[[form(s*x,y,t) for x,y in reduced(foot,k)] for k,t in
                              [(1.04,-.006),(1,.006),(.90,.009),(.86,.001)]])
            rail=[(0,.696),(.407,.696),(.457,.696),(.481,.692),(.488,.675),(.489,.617),(.489,.473),(.473,.409)]
            b.fixed.surface(b.bumper,[[form(s*x,y,t) for x,y in reduced(rail,k)]
                        for k,t in [(1.048,-.008),(1.028,.005),(1,.012),(.976,.009),(.96,-.001)]])
        group('Bumper · front with trapezoidal intake')
        for s in SIDES:b.beam(fog,s*.62,.588,.054)
        group('Lamp · recessed fog pair')
        guard=[(.375,.385,-.019),(.362,.365,-.033),(.354,.357,-.064),(.353,.343,-.215)]
        b.fixed.surface(b.steel,[[form(x*span,y,t) for x in seq(-1,1,14)] for y,span,t in guard])
        b.fixed.surface(b.void,[[(x,y,z) for x in (-.44,.44)] for y,z in
                    [(.363,1.596),(.353,1.438),(.417,1.38),(.42,1.62)]])
        group('Skid · folded aluminium guard')
    else:
        tails=[[(s*(x-.018*max(0,(x-.58)/.142)*max(0,(.533-y)/.059)),y)
                for x,y in rect(.55,.536,.344,.123,.018,4)] for s in SIDES]
        # The rear plate sits in a genuine opening with a deep plastic return.
        b.perforate(b.bumper,outer,tails,form,.036)
        for s in SIDES:
            # Wrap each corner inboard to the open-bottom number plate pocket.
            b.fixed.surface(b.grille,[[form(x*s,y,t) for x in seq(.226,.618,12)]
                               for y,t in [(.433,.001),(.426,.007),(.417,-.003)]])
            bezel=rect(s*.545,.539,.412,.18,.027,4)
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(bezel,k)]
                                for k,t in [(1.029,-.004),(1,.006),(.953,.012),(.89,.003)]],True)
            pressing(b.fixed,b.grille,rect(s*.275,.482,.121,.137,.018,3),
                     lambda x,y,t:(x,y,-1.74-t),.101,.005)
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
        b.fixed.hoop(b.steel,(s*.37,.361 if front else .385,d*1.584),(1,0,0),.034,.008,12,5)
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
        pressing(b.fixed,b.bumper,rect(-.594,y,.089,.094,.011,3),tab,.037,.003)
        b.fixed.bar(b.seal,(-.594,y-.035,b.B-.004),(-.594,y+.035,b.B-.004),.014,10)
        for x in (-.637,-.546):
            b.fixed.spin(b.steel,(x,y,b.B+.017),(0,0,-1),[(.006,-.003),(.006,.006)],8,True)
    pressing(b.fixed,b.seal,rect(.457,.951,.156,.085,.016,4),lambda x,y,d:(x,y,b.B-.002-d),.022,.003)
    pressing(b.fixed,b.bumper,rect(.457,.951,.131,.026,.008,3),lambda x,y,d:(x,y,b.B-.019-d),.022,.003)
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
    cover=b.finish('Piano black spare cap','15171c',.196,.08,coat=.8)
    b.fixed.spin(cover,b.tail,(0,0,-1),[(.248,.064),(.249,.086),(.239,.096),(.219,.097),(.207,.094),(.202,.091),(.198,.092),(0,.092)],48)
    b.fixed.spin(b.seal,b.tail,(0,0,-1),[(.205,.093),(.199,.094),(.195,.093)],44)
    pressing(b.fixed,cover,rect(0,y,.344,.031,.009,3),lambda u,v,t:(u,v,z-.096-t),.009,.002)
    b.fixed.spin(b.satin,(0,y,z-.096),(0,0,-1),[(.012,-.004),(.011,.001)],12,True)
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
