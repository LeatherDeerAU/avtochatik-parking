"""Original Mitsubishi Pajero Mini H58A, 2009 facelift. Metres, +Z nose, +X left.

Reference: Mitsubishi gallery via drom.ru/catalog/mitsubishi/pajero_mini/g_2008_321/
and the White Pearl Select 4WD dimensions at .../pajero_mini/54952/.
The body stations, opaque wheel tubs and suspension are drawn here, no donor mesh.
"""
from pathlib import Path
from math import sin,cos,tau,pi,sqrt
import bpy
from mathutils import Vector as V

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
from shapes import Batch,material,steel,trim,black,alloy,glass,rubber,cloth
output=Path.cwd()/'outputs/coachwork'
output.mkdir(exist_ok=True,parents=True)
paint=material('H58A White Pearl',(.89,.894,.861),.23,.264)
sill=material('H58A pearl cladding',(.66,.687,.697),.23,.325)
chrome=material('H58A chrome',(.89,.915,.96),.93,.115)
window=material('H58A solar glass',(.032,.068,.084),.36,.094)
window.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.68
window.surface_render_method='BLENDED'
quarter=material('H58A privacy glass',(.014,.028,.039),.23,.099)
quarter.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.84
quarter.surface_render_method='BLENDED'
amber=material('H58A indicator',(.96,.232,.009),.18,.18)
white=material('H58A dipped beams',(.86,.91,.98),.22,.134,(.96,.97,1))
red=material('H58A brake',(.46,.005,.009),.34,.173,(1,.018,.009))
white['lightRole']='headlight';red['lightRole']='brake'
plate=material('H58A kei yellow',(.895,.581,.026),.21,.34)
F,R=1.145,-1.135
radius=.3305
body=Batch('Cabin and panels')

def ring(batch,points):
    return [batch.vertex(p) for p in points]

def loft(batch,stations,m):
    """Closed loft with one cap per end and correspondingly ordered sections."""
    rows=[ring(batch,row) for row in stations]
    for a,b in zip(rows,rows[1:]):batch.connect(a,b,m)
    batch.face(rows[0][::-1],m);batch.face(rows[-1],m)

def round_poly(pts,r,steps=4):
    path=[]
    for i,point in enumerate(pts):
        p=V(point);a=V(pts[i-1])-p;b=V(pts[(i+1)%len(pts)])-p
        d=min(r,a.length*.45,b.length*.45)
        a=a.normalized()*d;b=b.normalized()*d
        for j in range(steps+1):
            t=j/steps
            path.append(tuple(p+a*(1-t)**2+b*t*t))
    return path

def rect(x,y,w,h,r):
    return round_poly([(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)],r,3)

def block(batch,m,pos,size,r=.009,axis=2):
    # Round the plan and the two rims independently for continuous reflections.
    dims=[0,1,2];dims.remove(axis)
    i,j=dims
    w,h,d=size[i],size[j],size[axis]
    r=min(r,w*.47,h*.47)
    b=min(r*.53,d*.38)
    stations=[]
    for depth,inset in [(-d*.5,b),(-d*.5+b*.32,b*.26),(-d*.5+b,0),
                        (d*.5-b,0),(d*.5-b*.32,b*.26),(d*.5,b)]:
        row=[]
        for x,y in rect(pos[i],pos[j],w-2*inset,h-2*inset,r-inset):
            v=list(pos);v[axis]+=depth;v[i]=x;v[j]=y;row.append(tuple(v))
        stations.append(row)
    loft(batch,stations,m)

def plate_shape(batch,m,path,map3,thickness=.009):
    loft(batch,[[map3(u,v,t) for u,v in path] for t in (-thickness,0)],m)

def pane(path,fn,m):
    # Black ceramic rim and a separate, slightly recessed glazing layer.
    cx=sum(x for x,y in path)/len(path);cy=sum(y for x,y in path)/len(path)
    inner=[(cx+.957*(x-cx),cy+.945*(y-cy)) for x,y in path]
    a=ring(body,[fn(x,y,.002) for x,y in path])
    b=ring(body,[fn(x,y,.003) for x,y in inner])
    body.connect(a,b,black)
    body.face(b,m)
    outer=[fn(x,y,.002) for x,y in path]
    body.pipe(outer+[outer[0]],.006,black,7)

# Continuous sill, tapered bumpers, convex belt, bonnet and open arches.
def arch(z):
    t=min(abs(z-F),abs(z-R))/.414
    return .343+.416*max(0,1-t**2.95)**(1/2.95)

def width(z):
    return .696-.098*max(0,(abs(z-.03)-1.44)/.176)**2

def shoulder(z):
    if z>.701:return 1.052-.135*(z-.701)-.062*max(0,(z-1.511)/.115)**2
    return 1.052-.022*(z-.701)

def shell():
    sections=[]
    stations=set([-.01,-1.544,-1.537,-1.524,-1.505,-1.48,-1.42,.695,1.58,1.598,1.608,1.616])
    for z in [F,R]:
        for n in range(41):
            u=cos(pi*n/40)
            stations.add(round(z+.414*(1 if u>0 else -1)*abs(u)**(2/2.95),6))
    for z in [-1.5,-1.38,-.88,-.725,-.68,-.55,-.4,-.17,.23,.38,.55,.666,.812,1.1,1.35,1.52]:
        if all(abs(z-v)>.004 for v in stations):stations.add(z)
    for z in sorted(stations):
        w,b,t=width(z),arch(z),shoulder(z)
        side=[(.42,.302),(.465,.326),(.469,b+.006),(w-.041,b),
              (w-.012,b+.018),(w-.003,b+(.84-b)*.58),
              (w,.839),(w-.005,.865),(w-.006,t-.032),
              (w-.013,t-.016),(w-.038,t-.004),(w-.09,t+.006),(.34,t+.023),(.13,t+.029)]
        sections.append([(x,y,z) for x,y in side]+[(-x,y,z) for x,y in side[::-1]])
    loft(body,sections,paint)
    # The outer lip follows a squared arch, with a folded return into the wheel tub.
    for s in (-1,1):
        for centre in (F,R):
            rows=[]
            for n in range(41):
                a=pi*n/40
                u=(1 if cos(a)>0 else -1)*abs(cos(a))**(2/2.95);v=sin(a)**(2/2.95)
                profile=[(.672,.411),(.707,.411),(.73,.416),(.7375,.427),(.734,.446),(.714,.479),(.691,.491),(.639,.492)]
                rows.append([(s*(x-.059*max(0,(abs(centre+r*u)-1.493)/.137)**2),.342+r*v,centre+r*u) for x,r in profile])
            loft(body,rows,paint)
            # Inner dark liner and suspension behind the steering tyre.
            liner=[]
            for n in range(33):
                a=pi*n/32
                u=(1 if cos(a)>0 else -1)*abs(cos(a))**(2/2.95)
                v=sin(a)**(2/2.95)
                liner.append([(s*x,.338+r*v,centre+r*u) for x,r in [(.413,.395),(.685,.395),(.685,.416),(.413,.416)]])
            loft(body,liner,black)
            block(body,black,(s*.454,.535,centre),(.053,.468,.788),.095,0)
        block(body,sill,(s*.673,.454,.005),(.073,.192,1.405),.048,0)
        block(body,trim,(s*.651,.332,.005),(.106,.066,1.341),.027,0)
    block(body,trim,(0,.301,0),(.91,.132,2.77),.047,1)
    for z in [F,R]:
        body.lathe((0,.313,z),(1,0,0),[(.046,-.588),(.035,.588)],black,24,False)
        body.lathe((0,.307,z),(1,0,0),[(.054,-.153),(.112,-.05),(.112,.05),(.054,.153)],trim,20,False)

def cabin():
    # A shallow crowned roof with 35 mm rolled edges.
    roof=[]
    for y,w,depth,r in [(1.531,1.198,1.684,.074),(1.57,1.205,1.658,.101),
        (1.607,1.183,1.611,.118),(1.626,1.1,1.512,.13),(1.635,.794,1.28,.116)]:
        roof.append([(x,y,z) for x,z in rect(0,-.55,w,depth,r)])
    loft(body,roof,paint)
    for s in [-1,1]:
        def side(z,y,t=0):return (s*(.687-.169*(y-1.047)+t),y,z)
        def pillar(path):plate_shape(body,paint,path,lambda u,v,t:side(u,v,t-.003),.053)
        pillar([(.71,1.04),(.58,1.057),(.146,1.548),(.269,1.572)])
        pillar([(-.679,1.049),(-.349,1.049),(-.362,1.555),(-.631,1.555)])
        pillar([(-1.523,1.067),(-1.277,1.074),(-1.171,1.551),(-1.362,1.56)])
        pillar([(z,y) for z,y in [(-1.475,1.075),(.635,1.033),(.591,1.076),(-1.464,1.115)]])
        pillar([(-1.342,1.511),(.213,1.524),(.243,1.568),(-1.32,1.579)])
        pane(round_poly([(.591,1.054),(-.438,1.081),(-.458,1.53),(.172,1.512)],.067),side,window)
        pane(round_poly([(-.492,1.534),(-1.245,1.53),(-1.411,1.094),(-.581,1.081)],.103),side,quarter)
    def front(x,y,t):
        return x,y,.703-.877*(y-1.047)-.048*(x/.639)**2+t
    def rear(x,y,t):
        return x,y,-1.551+.402*(y-1.089)+.038*(x/.63)**2-t
    pane(round_poly([(-.675,1.057),(.675,1.057),(.575,1.556),(-.575,1.556)],.074),front,window)
    pane(round_poly([(-.632,1.095),(.632,1.095),(.56,1.546),(-.56,1.546)],.083),rear,quarter)
    for s in (-1,1):
        for d in (0,.013):
            body.pipe([(s*(.663-.09*j/14-d),1.038+.53*j/14,.671-.46*j/14) for j in range(15)],.029,paint,9)
        body.pipe([(s*.636,1.063,-1.493),(s*.598,1.32,-1.423),(s*.572,1.554,-1.329)],.054,paint,10)
    block(body,paint,(0,.895,1.585),(1.251,.063,.078),.026)
    block(body,paint,(0,.551,1.614),(1.37,.307,.167),.064)
    block(body,paint,(0,.511,-1.533),(1.36,.282,.112),.047)
    body.lathe((0,.852,-1.51),(0,0,-1),[(.27,-.015),(.325,.053),(.325,.125),(.312,.171),(.285,.18)],rubber,64,False)
    body.lathe((0,.852,-1.51),(0,0,-1),[(.309,.119),(.32,.153),(.312,.177),(.284,.1875)],paint,64,False)

def badge(x,y,z,scale,sign=1,finish=chrome,batch=body):
    for k in range(3):
        a=k*tau/3
        def pos(u,v,h):
            return x+scale*(cos(a)*u+sin(a)*v),y+scale*(cos(a)*v-sin(a)*u),z+sign*h
        plate_shape(batch,finish,[(0,.02),(.287,.51),(0,1),(-.287,.51)],pos,.006)

def number(x,y,z,s):
    # Small yellow kei plate. Hand-drawn local type, no real registration.
    block(body,trim,(x,y,z),(.249,.136,.013),.009)
    block(body,plate,(x,y,z+s*.009),(.232,.12,.008),.006)
    alphabet={
        'H':[[(0,0),(0,1)],[(1,0),(1,1)],[(0,.51),(1,.51)]],
        '5':[[(1,1),(0,1),(0,.55),(.8,.55),(1,.43),(1,.14),(.8,0),(0,0)]],
        '8':[[[.25,.51],[0,.66],[0,.89],[.16,1],[.84,1],[1,.89],[1,.66],[.75,.51],[.25,.51],[0,.37],[0,.12],[.2,0],[.8,0],[1,.12],[1,.37],[.75,.51]]],
        'A':[[(0,0),(.38,1),(.62,1),(1,0)],[(.1,.36),(.9,.36)]]}
    for i,c in enumerate('H58A'):
        for path in alphabet[c]:
            body.pipe([(x+s*(-.087+i*.047+u*.033),y-.036+v*.061,z+s*.014) for u,v in path],.004,black)
    for dx in [-.094,.094]:body.lathe((x+dx,y+.043,z+s*.013),(0,0,s),[(.006,-.003),(.005,.003)],steel,8,False)

def fascia():
    # The facelift has horizontal double rails, separate fog lamps and a
    # trapezoidal headlamp rather than round sealed beams.
    block(body,trim,(0,.787,1.622),(.848,.195,.055),.02)
    block(body,black,(0,.789,1.645),(.786,.175,.023),.012)
    for i in range(-9,10):body.pipe([(i*.041,y,1.657) for y in (.711,.862)],.0037,trim,5)
    for y in (.725,.78,.834):
        block(body,steel,(0,y+.004,1.658),(.775,.009,.012),.003)
    for y in [.756,.831]:
        for s in (-1,1):
            block(body,chrome,(s*.216,y,1.665),(.335,.027,.02),.006)
            body.pipe([(s*.051,y+.011,1.676),(s*.38,y+.011,1.676)],.0028,alloy)
    badge(0,.777,1.683,.079)
    block(body,black,(0,.549,1.692),(.654,.166,.017),.029)
    for y in [.496,.548,.602]:
        block(body,sill if y==.548 else trim,(0,y,1.702),(.652,.014,.009),.004)
    number(0,.558,1.712,1)
    block(body,trim,(0,.397,1.58),(.84,.079,.198),.035)
    for s in (-1,1):
        block(body,sill,(s*.369,.538,1.672),(.114,.27,.078),.031)
        def lamp(x,y,d):
            return (s*x,y,1.665-.036*(x-.387)-1.24*max(0,x-.49)**2-(.82-y)*.07+d)
        path=round_poly([(.378,.695),(.397,.87),(.651,.862),(.68,.735),(.613,.691)],.026)
        plate_shape(body,black,path,lamp,.082)
        plate_shape(body,alloy,round_poly([(.391,.703),(.409,.86),(.644,.854),(.665,.74),(.608,.701)],.023),lambda x,y,d:lamp(x,y,d+.006),.008)
        body.pipe([lamp(x,y,.008) for x,y in path+[path[0]]],.005,chrome)
        def optic(x,y,r):
            base=lamp(x,y,.009)
            axis=(s*.066,.017,1)
            for ratio,offset,mat in [(1,.002,steel),(.88,.006,chrome),(.76,.009,glass),(.52,.011,white),(.32,.013,chrome)]:
                body.lathe(base,axis,[(r*ratio,offset-.004),(r*ratio*.95,offset+.001)],mat,32,False)
        optic(.487,.786,.069)
        # Chromed bezel, stepped lens and reflector ribs at +Z.
        body.lathe(lamp(.487,.786,.014),(s*.066,.017,1),[(.066,.001),(.069,.003),(.067,.006),(.064,.004)],chrome,44)
        for j in range(11):
            a=tau*(j+.5)/11
            body.pipe([lamp(.487+cos(a)*r,.786+sin(a)*r,.021) for r in (.052,.062)],.0014,alloy,4)
        optic(.582,.746,.028)
        for i in range(6):
            x=.581+.011*i
            body.pipe([lamp(x,.793,.013),lamp(x,.842,.011)],.004,chrome if i%2 else amber)
        for y in (.709,.716,.724):
            body.pipe([lamp(.41,y,.011),lamp(.563,y,.011)],.002,steel)
        fog=(s*.555,.549,1.678)
        body.lathe(fog,(0,0,1),[(.075,-.036),(.087,.009),(.081,.022),(.071,.029),(.061,.026)],sill,36)
        body.lathe(fog,(0,0,1),[(.067,.023),(.053,.03),(.048,.031)],black,36,False)
        body.lathe(fog,(0,0,1),[(.051,.028),(.039,.035),(.028,.038)],chrome,36,False)
        body.lathe(fog,(0,0,1),[(.036,.034),(.026,.04),(.016,.043)],glass,36,False)
        body.pipe([(s*.451,.4,1.568),(s*.456,.341,1.61),(s*.489,.341,1.632),(s*.502,.404,1.6)],.012,steel,9)
        body.pipe([(s*x,shoulder(z)+y,z) for x,y,z in [(.571,.012,.693),(.56,.012,1.23),(.558,.012,1.48),(.519,.021,1.577),(.469,.027,1.595)]],.0045,trim)
    # Intercooler intake, chamfered lip and inset vanes.
    loft(body,[[(x,y,z) for x,y in row] for z,row in [
        (.786,[(-.139,1.045),(-.107,1.077),(.107,1.077),(.139,1.045)]),
        (1.094,[(-.147,.99),(-.11,1.091),(.11,1.091),(.147,.99)]),
        (1.152,[(-.141,1.001),(-.097,1.086),(.097,1.086),(.141,1.001)])]],paint)
    block(body,black,(0,1.052,1.152),(.207,.054,.009),.013)
    block(body,steel,(0,1.053,1.158),(.19,.004,.005),.001)
    # Recessed fairlead in the centre of the skid plate.
    block(body,steel,(0,.405,1.681),(.202,.059,.022),.015)
    block(body,black,(0,.405,1.694),(.16,.026,.008),.011)
    body.pipe([(-.023,.407,1.701),(-.017,.371,1.708),(.017,.371,1.708),(.023,.407,1.701)],.008,amber)

def doors():
    for s in [-1,1]:
        def side(path,r=.0035,m=black):
            body.pipe([(s*x,y,z) for x,y,z in path],r,m,6)
        side([(.681,1.044,.667),(.692,.958,.684),(.696,.865,.698),(.694,.628,.69),
              (.705,.529,.672),(.71,.403,.646),(.704,.382,.57),(.704,.382,-.414),
              (.71,.403,-.482),(.706,.528,-.525),(.695,.741,-.542),(.692,1.061,-.502),
              (.617,1.51,-.482),(.602,1.552,-.46),(.6,1.555,.135),(.6,1.545,.21),(.68,1.044,.667)])
        side([(.676,1.046,.669),(.693,1.048,.543),(.69,1.077,-.442)],.009,trim)
        side([(.666,1.065,.641),(.612,1.108,.671),(.597,1.541,.233),(.601,1.56,.196)],.005,paint)
        # Subtle shoulder break continuing all the way into the lamp seam.
        side([(width(z)-.003,.884-.021*z,z) for z in [i/100 for i in range(-147,157,6)]],.004,sill)
        block(body,trim,(s*.694,.934,-.368),(.019,.063,.149),.027,0)
        block(body,paint,(s*.708,.94,-.368),(.024,.043,.144),.02,0)
        body.lathe((s*.697,.867,-.406),(s,0,0),[(.018,-.012),(.014,.007)],chrome,18,False)
        body.lathe((s*.694,.846,.786),(s,0,0),[(.028,-.016),(.022,.011)],amber,18,False)
        side([(.701,.376,.66),(.706,.374,0),(.701,.376,-.669)],.013,chrome)
        # RHD mirrors on triangular feet.
        plate_shape(body,black,[(.443,1.055),(.617,1.052),(.47,1.21)],lambda z,y,d:(s*(.695+d),y,z),.075)
        side([(.65,1.075,.525),(.743,1.094,.528),(.777,1.13,.53)],.027,trim)
        block(body,paint,(s*.806,1.172,.533),(.178,.135,.098),.041)
        block(body,trim,(s*.808,1.171,.489),(.173,.127,.025),.034)
        block(body,glass,(s*.809,1.17,.476),(.149,.102,.008),.029)
        # Twin wipers, rubber roof channels and pressed ribs.
        x=.32*s
        body.pipe([(x-.224,1.084,.69),(x+.037,1.102,.666),(x+.203,1.11,.645)],.007,black)
        body.pipe([(x-.101,1.1,.675),(x+.256,1.114,.647)],.006,trim)
        side([(.531,1.61,.183),(.535,1.632,.074),(.536,1.632,-1.185),(.531,1.611,-1.285)],.008,trim)
        for x in [.167,.323]:
            side([(x,1.625,-1.195),(x,1.643,-1.112),(x,1.643,-.016),(x,1.624,.069)],.012,paint)
        block(body,rubber,(s*.62,.318,-1.528),(.193,.233,.025),.016)
        if s<0:
            # Filler door on the rear quarter.
            loop=[(s*.696,y,z) for z,y in rect(-.799,.906,.196,.165,.029)]
            body.pipe(loop+[loop[0]],.0033,trim)
    body.pipe([(.587,.96,1.431),(.592,1.032,1.425),(.584,1.076,1.408),(.57,1.094,1.392)],.013,paint)
    block(body,paint,(.57,1.103,1.377),(.09,.072,.062),.025)
    block(body,glass,(.57,1.105,1.344),(.073,.057,.009),.018)

def tail():
    block(body,trim,(0,1.084,-1.537),(1.205,.031,.043),.011)
    panel=round_poly([(-.535,.62),(.535,.62),(.572,1.105),(.511,1.521),(-.511,1.521),(-.573,1.105)],.088)
    line=[(x,y,-1.548+max(0,y-1.09)*.397) for x,y in panel]
    body.pipe(line+[line[0]],.0048,black)
    for s in [-1,1]:
        block(body,black,(s*.612,.897,-1.497),(.14,.332,.123),.038)
        for y,h,mat in [(.806,.135,red),(.921,.084,chrome),(1.002,.066,red)]:
            block(body,mat,(s*.614,y,-1.509),(.138,h,.121),.019)
            for j in [-1,0,1]:
                body.pipe([(s*.562,y+h*.203*j,-1.571),(s*.664,y+h*.203*j,-1.571)],.0024,white if mat==chrome else red)
        block(body,red,(s*.578,.549,-1.591),(.098,.036,.014),.012)
    block(body,trim,(.416,.873,-1.55),(.144,.062,.032),.019)
    block(body,paint,(.417,.88,-1.571),(.115,.023,.02),.006)
    block(body,red,(0,1.514,-1.403),(.254,.031,.039),.013)
    body.pipe([(.327,1.1,-1.57),(.495,1.259,-1.514),(.471,1.421,-1.44)],.009,black)
    body.pipe([(.5,1.185,-1.546),(.47,1.47,-1.427)],.0075,trim)
    # Printed heater lines follow the curved rear glass. At these dimensions
    # their radius is below 1.5 px in the closest garage view.
    for j in range(8):
        y=1.153+j*.045
        body.pipe([(x,y,-1.558+.402*(y-1.089)+.038*(x/.63)**2)
                   for x in [-.512,-.341,-.17,0,.17,.341,.512]],.0014,steel,4)
    for s in (-1,1):
        block(body,trim,(s*.562,.403,-1.564),(.145,.055,.048),.011)
        for k in range(5):
            body.pipe([(s*(.519+k*.023),.385,-1.589),(s*(.524+k*.023),.422,-1.589)],.0037,black,4)
        # Recessed reversing light lens dividers.
        for j in range(7):
            x=s*(.568+j*.0152)
            body.pipe([(x,.893,-1.574),(x,.947,-1.574)],.0019,steel,4)
    # Centred hard spare case, raised ribs, horizontal band and factory emblem.
    body.lathe((0,.852,-1.51),(0,0,-1),[(.242,.18),(.247,.19),(.254,.19),(.259,.18)],sill,64)
    block(body,sill,(0,.856,-1.68),(.645,.191,.058),.034)
    for y in [.781,.931]:
        body.pipe([(-.303,y,-1.707),(0,y,-1.708),(.303,y,-1.707)],.004,chrome)
    badge(0,.845,-1.724,.061,-1,steel)
    badge(.45,1.015,-1.561,.03,-1)
    number(.403,.478,-1.594,-1)
    body.lathe((-.45,.326,-1.548),(0,0,-1),[(.023,.008),(.023,.011)],black,24,False)
    body.lathe((-.45,.326,-1.523),(0,0,-1),[(.026,-.197),(.031,.01),(.029,.031),(.025,.027),(.021,-.177)],steel,22)
    body.pipe([(-.055,.384,-1.543),(-.044,.333,-1.586),(-.009,.332,-1.6),(.01,.389,-1.563)],.013,amber)

def interior():
    for s in [-1,1]:
        block(body,cloth,(s*.318,1.026,-.237),(.434,.462,.153),.074)
        block(body,cloth,(s*.318,1.351,-.232),(.253,.173,.108),.052)
        for dx in [-.061,.061]:body.pipe([(s*.318+dx,1.186,-.233),(s*.318+dx,1.307,-.233)],.009,steel)
        block(body,trim,(s*.312,1.277,-.975),(.235,.146,.119),.035)
    block(body,trim,(0,1.04,.485),(1.277,.174,.322),.06)
    block(body,trim,(0,1.474,.261),(.223,.066,.044),.015)
    body.pipe([(0,1.491,.274),(0,1.567,.23)],.013,black)
    body.lathe((-.301,1.127,.211),(0,.39,-1),[(.149,-.009),(.166,-.014),(.17,.007),(.154,.019),(.148,.003)],trim,33)
    body.pipe([(-.301,1.127,.211),(-.301,1.062,.45)],.047,black)
    body.pipe([(-.46,1.127,.211),(-.301,1.127,.211),(-.148,1.127,.211)],.025,trim)

def wheels():
    for z in (F,R):
        for s in (-1,1):
            name=('F' if z>0 else 'R')+('L' if s>0 else 'R')
            w=Batch(name)
            axis=(s,0,0);base=(0,0,0)
            w.lathe(base,axis,[(.19,-.079),(.258,-.089),(.293,-.086),(.319,-.078),(.328,-.059),(.328,.059),(.319,.078),(.291,.086),(.242,.09),(.196,.081)],rubber,56)
            w.lathe(base,axis,[(.178,-.076),(.195,-.074),(.202,.068),(.207,.084),(.198,.09),(.184,.088),(.178,.067)],alloy,52)
            w.lathe(base,axis,[(.152,-.036),(.153,.022)],steel,40,False)
            w.lathe(base,axis,[(.061,.012),(.073,.059),(.064,.087),(.034,.091)],alloy,36,False)
            for i in range(5):
                a=i*tau/5
                def spoke(r,t,x):return (s*x,cos(a)*r-sin(a)*t,sin(a)*r+cos(a)*t)
                outline=[(.052,-.031),(.093,-.025),(.188,-.037),(.194,.037),(.093,.025),(.052,.031)]
                loft(w,[[spoke(r,t,x) for r,t in outline] for x in [.032,.082]],alloy)
            # Match the depth of the outer nuts on the inner mounting face.
            # Meshopt centres a compressed node on its bounding box.
            w.lathe(base,axis,[(.041,-.096),(.05,-.08),(.054,-.032)],steel,20,False)
            for r in [.215,.292,.306]:
                w.lathe(base,axis,[(r-.002,.078),(r,.089),(r+.002,.081)],rubber,48)
            # Five lug nuts, hub cap, chamfered lip and open shoulder tread.
            w.lathe(base,axis,[(.039,.06),(.037,.092),(.032,.096)],chrome,24,False)
            for i in range(5):
                a=(i+.5)*tau/5
                centre=(0,.051*cos(a),.051*sin(a))
                w.lathe(centre,axis,[(.014,.06),(.013,.09)],black,12,False)
                w.lathe(centre,axis,[(.008,.08),(.008,.096)],steel,6,False)
            for r,t in ((.224,.09),(.257,.091),(.292,.087)):
                w.lathe(base,axis,[(r-.0016,t-.003),(r+.0016,t-.003),(r+.0016,t+.001),(r-.0016,t+.001)],rubber,52)
            for i in range(56):
                for row in [-1,0,1]:
                    a=tau*(i+.22*row)/56
                    def tread(x,y,z):
                        return (x+row*.046,cos(a)*y+sin(a)*(z+.23*x),sin(a)*y-cos(a)*(z+.23*x))
                    loft(w,[[tread(x,y,t) for x,t in [(-.022,-.014),(.022,-.014),(.022,.014),(-.022,.014)]] for y in (.319,.3302)],rubber)
            wheel=w.finish((s*.635,radius,z))
            wheel['wheel']=True;wheel['corner']=name;wheel['front']=z>0;wheel['radius']=radius

def assemble():
    shell()
    cabin()
    fascia()
    doors()
    tail()
    interior()
    wheels()
    # Keep the outer fairlead, spare cover and roof beads inside the catalogue
    # envelope, preserving the wheelbase and the arch clearance at full lock.
    front=max(-v[1] for v in body.v);back=max(v[1] for v in body.v)
    top=max(v[2] for v in body.v)
    def fit(y):
        d=abs(y)
        if d<1.53:return y
        return (1 if y>0 else -1)*(1.53+(d-1.53)*.1675/((back if y>0 else front)-1.53))
    body.v=[(x,fit(y),z if z<1.54 else 1.54+(z-1.54)*.095/(top-1.54)) for x,y,z in body.v]
    body.finish()
    bpy.context.view_layer.update()
    bpy.context.scene['wheelRadius']=radius
    path=output/'pajero-h58a'
    bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix('.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(path.with_suffix('.glb')),export_format='GLB',export_extras=True,export_yup=True)
assemble()
