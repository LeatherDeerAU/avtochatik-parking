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
    bpy.context.scene['treadWidth']=1.412
    bpy.context.scene['tyreWidth']=.228
    bpy.context.scene['sillLift']=.035
    bpy.context.scene['wheelbase']=2.25

def alloy(mesh,point,lathe,rubber):
    # Forged five-spoke wheel. Each blade has a recessed graphite centre,
    # separate diamond-cut land, and a radial return into the barrel.
    for i in range(5):
        phase=tau*i/5
        stations=[(.053,.030,.049),(.082,.036,.059),(.113,.028,.071),
                  (.161,.034,.075),(.180,.042,.071),(.19,.043,.061)]
        def xyz(sec,across,offset):
            rad,width,depth=sec
            a=across*width
            return point(hypot(rad,a),phase+atan2(a,rad),depth+offset)
        shape=[(-1,-.034),(1,-.034),(1,-.008),(.84,0),(.56,.001),(.39,-.006),
               (-.39,-.006),(-.56,.001),(-.84,0),(-1,-.008)]
        mesh.surface(b.rim,[[xyz(q,u,d) for u,d in shape] for q in stations],True,True)
        for side in SIDES:
            mesh.surface(b.satin,[[xyz(q,side*u,d) for u,d in [(.51,.0008),(.84,.0006),(.98,-.005)]]
                                  for q in stations[1:]])
        mesh.surface(b.grille,[[xyz(q,u,-.0054) for u in (-.34,.34)] for q in stations[2:5]])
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
                    for r,shift,w,x in [(.291,.025,.018,.1138),(.311,.008,.038,.1127),(.329,-.006,.042,.103)]])
    lathe(rubber,[(.223,.107),(.228,.1128),(.231,.1128)],40)

def grille_mesh(path,form):
    # Crossed diamond lattice sits behind the rolled edges of each slot.
    cx=sum(x for x,y in path)/len(path)
    cy=sum(y for x,y in path)/len(path)
    b.dish(b.void,path,form,.075)
    for i in range(-4,5):
        for j in (-1,0,1):
            x=cx+j*.026
            y=cy+i*.023
            b.fixed.surface(b.grille,[[form(x+u*k,y+v*k,z) for u,v in
                             [(0,-.013),(.014,0),(0,.013),(-.014,0)]]
                             for k,z in [(1,-.032),(.77,-.03)]],True)

def nose():
    w=.72
    def form(x,y,t):
        u=abs(x)/w
        return x,y,b.F+t-.021*u*u-.012*u**14-.002*((y-.796)/.167)**2
    border=rounded_loop(-w,w,.627,.966,.05,.043,20,6)
    inset=rounded_loop(-.704,.704,.646,.953,.051,.041,20,6)
    b.fixed.surface(b.enamel,[[form(x,y,d) for x,y in ring] for ring,d in
                 [(inset,-.01),(inset,.002),(border,.001),(reduced(border,1.01),-.014)]],True)
    b.fixed.surface(b.enamel,[[form(x,y,-.012) for x,y in reduced(border,1.01)],
        [(copysign(b.W-.007,x) if abs(x)>.65 else x,y,1.509+.148*(.969-y)) for x,y in border]],True)
    b.fixed.surface(b.void,[[(x,y,b.F-.117) for x in (-.681,.681)] for y in (.622,.968)])
    b.fixed.surface(b.seal,[[form(x,h,-.003) for x in seq(-.684,.684,28)] for h in (.965,.973)])
    for s in SIDES:
        # Filleted lamp returns bridge the constant-u edge of the wings.
        rows=[]
        for y in seq(.633,.966,12):
            p=b.at(7.65*s,b.vr(y))
            edge=form(s*w,y,-.006)
            rows.append([p,(s*(b.W-.010),y,p[2]+.016),
                         (s*(b.W-.012),y,edge[2]-.017),edge])
        b.fixed.surface(b.enamel,rows)
    group('Nose · painted lamp surround')
    def insert(x,y,t):return form(x,y,t+.004)
    b.fixed.surface(b.seal,[[insert(x,y,d) for x,y in reduced(inset,k)] for d,k in [(-.02,1.014),(0,1.006),(0,.984)]],True)
    slots=[rect(i*.128,.801,.091,.236,.026,4) for i in (-2,-1,0,1,2)]
    eyes=[oval(s*.448,.801,.138,.138,48) for s in SIDES]
    turns=[oval(s*.636,.802,.046,.046,28) for s in SIDES]
    b.perforate(b.bumper,inset,slots+eyes+turns,insert,.04)
    for slot in slots:
        grille_mesh(slot,insert)
        b.fixed.mould(b.grille,[insert(x,y,.002) for x,y in slot],.0032,5,True)
    pressing(b.fixed,b.seal,rect(0,.801,.112,.129,.025,3),lambda x,y,d:insert(x,y,d+.004),.027)
    b.crest(lambda x,y,t:insert(x,y+.801,t+.02),1.08)
    group('Grille · five recessed diamond vents')
    for s in SIDES:
        b.beam(insert,s*.448,.801,.137,detail=True)
        b.beam(insert,s*.636,.802,.046,True)
        # Amber fresnel lens and polished bezel.
        centre=insert(s*.636,.802,.002)
        b.fixed.spin(b.amber,centre,(0,0,1),[(.039,.002),(.034,.009),(.017,.014),(0,.015)],24)
        for j in (-2,-1,0,1,2):
            x=s*.636+j*.009
            b.fixed.bar(b.amber,insert(x,.779,.011),insert(x,.825,.011),.0014,5)
        group('Lamp · projector and indicator '+('L' if s>0 else 'R'))

def lamp(s,path,form):
    b.dish(b.chrome,path,form,.041)
    b.fixed.mould(b.seal,[form(x,y,.003) for x,y in path],.006,6,True)
    c=s*.487
    for offset,w,mat,lens in [(.124,.063,b.amber,b.amber),(.018,.138,b.stop,b.red),(-.102,.088,b.satin,b.lens)]:
        u=c+s*offset
        p=rect(u,.523,w,.093,.013,3)
        pressing(b.fixed,mat,p,lambda x,y,t:form(x,y,t+.002),.016,.005)
        for j in range(6):
            x=u+w*(j-2.5)*.136
            b.fixed.bar(mat,form(x,.491,.004),form(x,.554,.004),.0023,5)
        b.dome(lens,p,form,.007,.004)
    b.dome(b.lens,path,form,.008,.009)

def valance(front):
    d=1 if front else -1
    w=.785
    bot=.374 if front else .367
    top=.639 if front else .657
    def form(x,y,t):
        v=abs(x)/w
        depth=.044*v*v+.017*v**8 if front else .045*v*v+.04*v**10
        return x,y,d*(1.707+t-depth-.013*((top-y)/.29)**3)
    outer=rounded_loop(-w,w,bot,top,.071,.051,22,6,5)
    if not front:
        # Relieve the bumper top under the spare. The front and the return
        # share this contour so the raised rubber clears the entire recess.
        def notch(x,y):
            r=min(1.,abs(x-b.tail[0])/.265)
            return x,y-.077*(1-r*r)**2*max(0,(y-.60)/.057)
        outer=[notch(x,y) for x,y in outer]
    def wrap(p,f):
        x,y=p
        a=form(x,y,0)
        stop=(1.629-.116*(y-bot)) if front else -1.472
        return (x*(1+.029*sin(pi*f)),y+(top-y)*.036*f,blend(a,(x,y,stop),f)[2])
    b.fixed.surface(b.bumper,[[wrap(p,t) for p in outer] for t in (0,.09,.28,.61,1)],True)
    if front:
        intake=[(x*(1+(y-.53)*1.59),y) for x,y in rect(0,.531,.855,.181,.024,3)]
        holes=[oval(s*.608,.521,.085,.085,30) for s in SIDES]
        b.perforate(b.bumper,outer,[intake,*holes],form,.063)
        b.radiator(intake,form)
        b.fixed.surface(b.grille,[[form(x,y,t) for x,y in reduced(intake,k)] for k,t in
                           [(1.073,.003),(1.032,.009),(1.002,.007),(.971,-.008)]],True)
        for s in SIDES:
            b.fixed.surface(b.bumper,[[form(x,y,t) for x,y in reduced(holes[(s+1)//2],k)] for k,t in
                       [(1.175,0),(1.105,.007),(1,.008),(.96,-.008)]],True)
        pressing(b.fixed,b.grille,rect(0,.543,.343,.12,.012,3),
                 lambda u,v,t:(u,v,1.716+t),.132,.006)
        for side in SIDES:
            b.fixed.surface(b.bumper,[[form(side*x,y,t) for x in [.446,.598,.712]]
                  for y,t in [(.386,.001),(.352,-.01),(.335,-.049),(.344,-.086)]])
        # Return the front corners into the flare, rather than leaving
        # the two thin ends of the wheel mouldings visible in front view.
        for s in SIDES:
            b.fixed.surface(b.bumper,[[(s*x,y,z+off) for x,off in
                [(.708,-.027),(.744,.003),(.791,.006),(.806,-.001),(.814,-.013),(.81,-.042),(.788,-.071)]]
                for y,z in [(.391,1.702),(.403,1.706),(.47,1.686),(.541,1.663),(.585,1.653),(.621,1.634),(.636,1.623)]])
        group('Bumper · front with trapezoidal intake')
        for s in SIDES:b.beam(form,s*.608,.521,.079)
        group('Lamp · recessed fog pair')
        # Swept lower lip and folded bright metal skid under the sump.
        lip=[(.401,.54,.002),(.372,.516,.013),(.333,.452,.008),(.314,.414,-.024),(.315,.41,-.112)]
        b.fixed.surface(b.bumper,[[form(x*span,y,t) for x in seq(-1,1,20)] for y,span,t in lip])
        guard=[(.369,.398,.018),(.349,.391,.019),(.31,.338,-.008),(.29,.317,-.089),(.288,.318,-.187)]
        b.fixed.surface(b.satin,[[form(x*span,y,t) for x in seq(-1,1,18)] for y,span,t in guard])
        for sign in SIDES:
            b.fixed.surface(b.steel,[[form(sign*span,y,t),form(sign*(span-.028),y+.022,t-.056)] for y,span,t in guard])
        for x in seq(-.216,.216,5):
            pressing(b.fixed,b.void,rect(x,.344,.05,.018,.006,2),lambda u,v,t:form(u,v,.021+t+(v-.349)*.41),.006)
        for x in (-.314,.314):b.fixed.spin(b.chrome,form(x,.347,.021),(0,0,1),[(.009,-.005),(.009,.004)],8,True)
        # Turn the inner edge up to close the frame rail return.
        b.fixed.surface(b.void,[[form(x*span,y,t) for x in seq(-1,1,16)] for y,span,t in
                    [(.288,.318,-.187),(.331,.35,-.197),(.374,.391,-.136),(.392,.434,-.051)]])
        for s in SIDES:
            b.fixed.surface(b.grille,[[(s*x,y,z) for x in [.246,.435]]
                          for z,y in [(1.478,.311),(1.489,.432),(1.663,.423),(1.698,.354),(1.612,.304),(1.478,.311)]])
            b.fixed.surface(b.void,[[(s*x,y,z) for z,y in [(1.478,.31),(1.481,.417),(1.656,.413),(1.693,.353),(1.604,.308)]]
                          for x in (.419,.433)],True,True)
        group('Skid · folded aluminium guard')
    else:
        tails=[rect(s*.487,.523,.344,.123,.023,4) for s in SIDES]
        # The rear plate sits in a genuine opening with a deep plastic return.
        pocket=rect(0,.508,.405,.136,.021,3)
        b.perforate(b.bumper,outer,[*tails,pocket],form,.036)
        b.fixed.surface(b.seal,[[form(x,y,t) for x,y in reduced(pocket,k)] for k,t in
                       [(.927,-.019),(.908,-.030),(.78,-.032),(0,-.032)]],True)
        b.fixed.surface(b.grille,[[form(x,y,t) for x in seq(-.618,.618,26)]
                             for y,t in [(.432,.001),(.404,.007),(.383,-.003)]])
        group('Bumper · wraparound rear step')
        for s,path in zip(SIDES,tails):
            lamp(s,path,form)
            group('Lamp · triple rear cluster '+('L' if s>0 else 'R'))
    # The two moulded bumper guards follow the tow socket datum.
    for sign in SIDES:
        path=rect(sign*.246,.414 if front else .404,.145,.044,.014,3)
        pressing(b.fixed,b.bumper,path,lambda x,y,t:(x,y,d*(1.740+t)),.076,.007)
    # The outer lips of the tow sockets establish the ±1740 mm datums.
    y=.429 if front else .400
    def fair(u,v,t):return u,v,d*(1.740+t)
    b.perforate(b.steel,rect(0,y,.178,.044,.018,3),[rect(0,y,.124,.021,.01,3)],fair,.014)
    b.fixed.surface(b.steel,[[fair(x,v,t) for x,v in rect(0,y,.178,.044,.018,3)] for t in (0,-.054)],True)
    pressing(b.fixed,b.void,rect(0,y,.124,.021,.01,2),lambda u,v,t:fair(u,v,t-.004),.02)
    py=.544 if front else .508
    pz=1.729 if front else 1.691
    plate=bpy.data.materials.get('Reflective plate') or b.finish('Reflective plate','e2e7e6',.3,.16)
    for mat,width,h,z in [(b.seal,.359,.116,pz-.004),(plate,.345,.105,pz)]:
        pressing(b.fixed,mat,rect(0,py,width,h,.008,3),lambda u,v,t:(u,v,d*(z+t)),.019,.003)
    for x in [-.152,.152]:
        b.fixed.spin(b.steel,(x,py,d*(pz+.001)),(0,0,d),[(.005,-.004),(.005,.002)],8,True)
    b.word('JIMNY',(0,py+.005,d*(pz+.005)),.231,b.void,not front)
    group('Plate and winch · '+('front' if front else 'rear'))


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
        b.fixed.spin(b.seal,(x,b.belt+.005,.848),(0,1,0),[(.019,-.034),(.018,.004),(.012,.009)],12,True)
    group('Scuttle vents and wiper bearings')

def gate():
    # On a rear elevation the right side of the image is negative car X.
    for y in (.774,1.024):
        def tab(x,h,t):return x,h,b.B+.019-t
        pressing(b.fixed,b.bumper,rect(-.591,y,.157,.052,.014,3),tab,.045,.006)
        b.fixed.bar(b.seal,(-.594,y-.035,b.B-.004),(-.594,y+.035,b.B-.004),.014,10)
        for x in (-.637,-.546):
            b.fixed.spin(b.steel,(x,y,b.B+.017),(0,0,-1),[(.006,-.003),(.006,.006)],8,True)
    pressing(b.fixed,b.seal,rect(.408,.989,.186,.062,.025,4),lambda x,y,d:(x,y,b.B-.002-d),.029,.006)
    pressing(b.fixed,b.bumper,rect(.408,.997,.168,.035,.012,3),lambda x,y,d:(x,y,b.B-.023-d),.028,.005)
    b.fixed.spin(b.chrome,(.474,.921,b.B),(0,0,-1),[(.011,-.018),(.011,.005)],10,True)
    b.word('SUZUKI',(.405,.818,b.B-.013),.163,b.chrome,True)
    b.word('Jimny',(-.48,.737,b.B-.006),.115,b.chrome,True)
    # The door skin ends below the window. Support the full-width spare
    # at the hub, with a circular flange and gussets on the tailgate.
    x,y,z=b.tail
    b.fixed.spin(b.steel,(x,y,b.B),(0,0,-1),[(.151,-.022),(.149,.024),(.085,.062),(.083,.122)],24,True)
    group('Gate · right hinges, latch and carrier')
    b.rolling(0,0,1,True)
    group('Spare · 690 × 228 mm')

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
