"""Original closed-volume bee/raven/serpent anatomy and equine facial polish.
Loaded by build_remaining_animals.py; coordinates Z-up, front -Y.
"""
from mathutils.bvhtree import BVHTree
FINAL_LEGS={}
def final_materials(label,scale=False):
 global FINAL_SKIN,FINAL_DETAIL
 FINAL_SKIN=mat('creature_anatomical_scale_serpent',(.2,.2,.2),0,.7) if scale else hide if label=='horse' else mat('creature_anatomical_'+label,(.2,.2,.2),0,.72)
 if scale:FINAL_SKIN['serpentSkin']=True
 elif label=='horse':FINAL_SKIN['horseCoat']=True
 else:FINAL_SKIN['packedCreatureSkin']=True
 FINAL_DETAIL=mat('creature_anatomical_packed_detail_'+label,(.04,.03,.02),0,.6);FINAL_DETAIL['packedCreatureDetail']=True

def final_pack(o,color,rough=.7,bone='body',attach=True):
 for poly in o.data.polygons:
  for li in poly.loop_indices:
   o.data.color_attributes['Color'].data[li].color=(*color,1)
   if not o.data.materials[0].name.startswith('creature_anatomical_scale'):o.data.uv_layers.active.data[li].uv=(rough,0)
 return bind(o,bone) if attach else o

def final_orb(name,p,s,c,rough=.7,bone='body',fine=False,segments=16,rings=10):
 return final_pack(sphere(name,p,s,FINAL_DETAIL if fine else FINAL_SKIN,c=c,segments=segments,rings=rings),c,rough,bone)
def final_line(name,p,r,c,rough=.7,bone='body',fine=False,sides=8):
 return final_pack(tube(name,p,r,FINAL_DETAIL if fine else FINAL_SKIN,c=c,sides=sides),c,rough,bone)
def final_loft(name,sections,c,rough=.7,bone='body',sides=28,sub=3,angular=.86,attach=True,fine=False):
 v=[];f=[]
 for j in range(len(sections)-1):
  a=sections[max(0,j-1)];b=sections[j];cc=sections[j+1];d=sections[min(len(sections)-1,j+2)]
  for k in range(sub):
   t=k/sub;x,y,z,rx,rz=[.5*(2*b[q]+(-a[q]+cc[q])*t+(2*a[q]-5*b[q]+4*cc[q]-d[q])*t*t+(-a[q]+3*b[q]-3*cc[q]+d[q])*t*t*t) for q in range(5)]
   for i in range(sides):
    ang=i*math.tau/sides;v.append((x+math.copysign(abs(cos(ang))**angular,cos(ang))*max(.0004,rx),y,z+math.copysign(abs(sin(ang))**angular,sin(ang))*max(.0004,rz)))
 x,y,z,rx,rz=sections[-1]
 for i in range(sides):a=i*math.tau/sides;v.append((x+math.copysign(abs(cos(a))**angular,cos(a))*rx,y,z+math.copysign(abs(sin(a))**angular,sin(a))*rz))
 rows=len(v)//sides;ascending=sections[-1][1]>sections[0][1]
 for row in range(rows-1):
  for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,a+sides,b+sides,b))
 f.extend([tuple(range(sides)),tuple(reversed(range((rows-1)*sides,rows*sides)))])
 if not ascending:f=[tuple(reversed(face)) for face in f]
 return final_pack(mesh(name,v,f,FINAL_DETAIL if fine else FINAL_SKIN,c=c,smooth=True),c,rough,bone,attach)

def final_leaf(name,base,tip,width,c,bone,thick=.002,rough=.7,rows=8,sides=8,fine=False):
 # A cupped, tapered closed volume, rather than coincident front/back planes.
 a=Vector(base);b=Vector(tip);axis=(b-a).normalized();cross=axis.cross(Vector((0,0,1))).normalized();up=axis.cross(cross).normalized();v=[];f=[]
 for row in range(rows+1):
  t=row/rows;center=a.lerp(b,t)+up*sin(pi*t)*width*.10;w=max(width*.025,sin(pi*t)**.65*width);h=max(thick*.15,sin(pi*t)**.5*thick)
  for i in range(sides):ang=i*math.tau/sides;v.append(center+cross*cos(ang)*w+up*sin(ang)*h)
 for row in range(rows):
  for i in range(sides):q=row*sides+i;r=row*sides+(i+1)%sides;f.append((q,r,r+sides,q+sides))
 f.extend([tuple(reversed(range(sides))),tuple(range(rows*sides,(rows+1)*sides))])
 return final_pack(mesh(name,v,f,FINAL_DETAIL if fine else FINAL_SKIN,c=c,smooth=True),c,rough,bone)

def final_eye_pair(head,targets,size,color=(.008,.009,.007),pupil=True,compound=False):
 head.data.update();bvh=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 for target in targets:
  p,n,_,_=bvh.find_nearest(Vector(target));t=n.cross(Vector((0,0,1))).normalized();up=n.cross(t).normalized();orient=Matrix((t,up,n)).transposed().to_euler()
  o=final_orb('Fitted compound eye' if compound else 'Fitted cornea',p-n*size*.06,(size,size*(1.20 if compound else .84),size*.24),color,.22,'head',True,24,14);o.rotation_euler=orient
  if pupil:
   o=final_orb('Inset pupil',p+n*size*.14,(size*.43,size*.59,size*.105),(.003,.004,.003),.20,'head',True,16,8);o.rotation_euler=orient
  if compound:
   # Small opaque lens caps follow the convex eye instead of floating beads.
   for row in range(-2,3):
    for col in range(-2,3):
     x=(col+(row%2)*.5)*.31;z=row*.31
     if x*x+z*z>.7:continue
     at=p+t*x*size+up*z*size*1.2+n*size*(.22*math.sqrt(max(0,1-x*x-z*z))-.035)
     o=final_orb('Compound lens facet',at,(size*.13,size*.13,size*.015),(.028,.021,.012),.33,'head',True,6,4);o.rotation_euler=orient
 return bvh

def build_bee():
 global rootz,FINAL_LEGS
 rootz=0;FINAL_LEGS={};final_materials('bee')
 thorax=final_loft('Bee rounded thoracic plates',[(0,-.19,.025,.036,.045),(0,-.12,.037,.095,.091),(0,-.015,.022,.098,.096),(0,.08,.012,.056,.063)],(.20,.118,.029),.88)
 abdomen=final_loft('Continuous striped bee gaster',[(0,.065,.009,.037,.043),(0,.14,.0,.092,.075),(0,.25,-.010,.088,.071),(0,.34,-.021,.05,.046),(0,.394,-.035,.003,.005)],(.43,.275,.053),.63,sides=32,sub=5)
 for poly in abdomen.data.polygons:
  for li in poly.loop_indices:
   q=abdomen.data.vertices[abdomen.data.loops[li].vertex_index].co;stripe=sin((q.y-.075)*83)>.12;c=(.050,.030,.011) if stripe else (.49,.305,.061)
   shade=.8+.2*max(0,(q.z+.055)/.12);abdomen.data.color_attributes['Color'].data[li].color=(*(x*shade for x in c),1)
 joint('head',(0,-.14,.03),(0,-.25,.035))
 head=final_loft('Bee cephalic shield and cheek planes',[(0,-.328,.017,.014,.026),(0,-.302,.024,.050,.061),(0,-.259,.037,.070,.074),(0,-.212,.035,.063,.067),(0,-.176,.026,.025,.040)],(.067,.040,.015),.63,'head',sub=4,sides=28)
 final_eye_pair(head,[(s*.065,-.26,.052) for s in [-1,1]],.030,(.029,.020,.009),False,True)
 for x,y in [(-.020,-.238),(0,-.225),(.020,-.238)]:final_orb('Bee crown ocellus',(x,y,.108),(.005,.006,.003),(.01,.008,.003),.24,'head',True,12,6)
 for side in [-1,1]:
  n='jaw'+('L' if side<0 else 'R');a=(side*.029,-.299,-.012);joint(n,a,(side*.011,-.346,-.019),'head')
  final_line('Toothed bee mandible',[a,(side*.036,-.327,-.014),(side*.012,-.348,-.019)],[.009,.008,.001],(.10,.05,.014),.40,n,True,12)
  n='antenna'+('L' if side<0 else 'R');a=(side*.027,-.297,.07);b=(side*.050,-.365,.14);c=(side*.093,-.412,.12);joint(n,a,b,'head');joint(n+'Tip',b,c,n)
  final_line('Bee antennal scape',[a,b],[.0045,.004],(.19,.10,.022),.65,n,sides=10)
  final_line('Bee segmented flagellum',[b,Vector(b).lerp(Vector(c),.6),c],[.004,.004,.001],(.065,.034,.01),.65,n+'Tip',sides=10)
  for j in range(3):
   leg='leg'+str(j)+('L' if side<0 else 'R');hip=(side*.065,-.07+j*.058,-.031);knee=(side*.12,-.048+j*.066,-.104);foot=(side*.15,-.105+j*.10,-.16);joint(leg,hip,knee);joint(leg+'Lower',knee,foot,leg);FINAL_LEGS[leg]=(Vector(hip),Vector(knee),Vector(foot))
   final_line('Bee coxa and femur',[hip,Vector(hip).lerp(Vector(knee),.32),knee],[.007,.011,.006],(.11,.064,.019),.63,leg,sides=12)
   final_line('Flattened bee tibia',[knee,Vector(knee).lerp(Vector(foot),.55),foot],[.006,.009 if j==2 else .005,.002],(.23,.131,.022),.63,leg+'Lower',sides=10)
   final_line('Bee tarsal hooks',[foot,(side*.165,foot[1]-.024,foot[2]+.004),(side*.159,foot[1]-.030,foot[2]+.012)],[.0025,.0015,.0004],(.05,.027,.008),.46,leg+'Lower',True,6)
  for j in range(2):
   n=('wingL' if side<0 else 'wingR')+('Hind' if j else '');a=(side*.07,-.05+j*.09,.055);b=(side*.23,-.09+j*.14,.07);end=(side*(.47-j*.11),-.13+j*.25,.064);joint(n,a,b);joint(n+'Tip',b,end,n)
   wing=final_leaf('Closed cupped bee wing',a,end,.073 if j else .093,(.39,.36,.25),n,thick=.0018,rough=.36,rows=12,sides=12,fine=True)
   # Blend the distal membrane to its wrist; the vein follows the same weights.
   def wing_weights(o):
    vg=o.vertex_groups.new(name=n+'Tip');axis=Vector(end)-Vector(a)
    for v in o.data.vertices:
     q=o.matrix_world@v.co;t=max(0,min(1,((q-Vector(a)).dot(axis)/axis.length_squared-.35)/.5));o.vertex_groups[n].add([v.index],1-t,'REPLACE');vg.add([v.index],t,'REPLACE')
   wing_weights(wing)
   for k in range(3):
    start=Vector(a).lerp(Vector(end),.14);tip=Vector(a).lerp(Vector(end),.86)+Vector((0,(k-1)*.036,.002));o=final_line('Bee wing venation',[start,start.lerp(tip,.5)+Vector((0,0,.006)),tip],[.0015,.0011,.0003],(.14,.115,.059),.54,n,True,6);wing_weights(o)
 # Opaque small locks give the thorax a furry silhouette at no alpha cost.
 for row in range(8):
  y=-.135+row*.024
  for j in range(18):
   a=j*math.tau/18;x=cos(a)*.09;z=.026+sin(a)*.084
   if z<-.04:continue
   start=Vector((x,y,z));end=start+Vector((cos(a)*.005,.007,sin(a)*.005));final_line('Bee thoracic pile',[start,start.lerp(end,.5),end],[.0018,.001,.0001],(.33,.204,.043),.96,sides=5)

def build_raven():
 global rootz
 rootz=0;final_materials('raven')
 final_loft('Raven breast keel and back',[(0,-.23,.045,.034,.06),(0,-.16,.036,.078,.102),(0,-.03,.018,.115,.124),(0,.13,-.005,.087,.102),(0,.26,-.015,.032,.05)],(.025,.033,.041),.73,sub=4,sides=32)
 joint('head',(0,-.13,.06),(0,-.29,.11))
 neck=final_loft('Raven throat neck and nape',[(0,-.30,.105,.044,.07),(0,-.25,.09,.063,.088),(0,-.20,.055,.068,.097),(0,-.15,.026,.08,.10)],(.029,.036,.042),.77,'head',sub=3)
 # Blend the nape into the chest; no rigid cut-off collar when it nods.
 neck.vertex_groups.new(name='body')
 for v in neck.data.vertices:
  t=max(0,min(1,(-v.co.y-.15)/.10));neck.vertex_groups['head'].add([v.index],t,'REPLACE');neck.vertex_groups['body'].add([v.index],1-t,'REPLACE')
 head=final_loft('Raven angular cranium and orbital planes',[(0,-.379,.106,.021,.029),(0,-.345,.13,.056,.059),(0,-.29,.141,.076,.068),(0,-.239,.126,.063,.065),(0,-.205,.088,.030,.034)],(.024,.030,.036),.66,'head',sub=4)
 final_eye_pair(head,[(s*.070,-.303,.146) for s in [-1,1]],.014,(.024,.019,.008))
 final_loft('Raven upper hooked bill',[(0,-.486,.085,.002,.005),(0,-.463,.098,.010,.016),(0,-.414,.112,.026,.025),(0,-.356,.112,.038,.033),(0,-.338,.102,.025,.026)],(.023,.024,.022),.42,'head',sub=3,fine=True,sides=20)
 joint('jaw',(0,-.337,.098),(0,-.446,.080),'head')
 final_loft('Articulated raven lower bill',[(0,-.47,.080,.002,.002),(0,-.423,.078,.018,.008),(0,-.365,.081,.029,.013),(0,-.329,.084,.014,.008)],(.037,.035,.028),.47,'jaw',sub=3,fine=True,sides=16)
 for side in [-1,1]:final_orb('Raven nasal aperture',(side*.021,-.405,.124),(.006,.010,.002),(.006,.007,.006),.81,'head',True,12,6)
 joint('tail0',(0,.18,-.012),(0,.41,-.035))
 for i in range(9):final_leaf('Closed raven tail feather',((i-4)*.009,.155,-.027),((i-4)*.028,.45-abs(i-4)*.011,-.040),.021,(.036,.041,.047),'tail0',thick=.0024)
 for side in [-1,1]:
  n='wingL' if side<0 else 'wingR';a=(side*.080,-.095,.054);b=(side*.26,-.12,.055);end=(side*.56,.045,.012);joint(n,a,b);joint(n+'Tip',b,end,n)
  # Closed feather-covered patagium wraps the arm and wrist.
  outline=[Vector(a)+Vector((0,-.02,0)),Vector(b)+Vector((0,-.012,0)),Vector(end)+Vector((side*.025,0,0)),Vector((side*.42,.115,.018)),Vector((side*.16,.07,.025))];verts=[]
  for dz in [-.012,.012]:verts.extend([q+Vector((0,0,dz)) for q in outline])
  faces=[tuple(reversed(range(5))),tuple(range(5,10))]+[(i,(i+1)%5,(i+1)%5+5,i+5) for i in range(5)]
  if side<0:faces=[tuple(reversed(f)) for f in faces]
  covered=final_pack(mesh('Raven closed feathered leading edge',verts,faces,FINAL_SKIN,c=(.036,.043,.049),smooth=True),(.036,.043,.049),.76,n)
  covered.vertex_groups.new(name=n+'Tip')
  for v in covered.data.vertices:
   t=max(0,min(1,(abs(v.co.x)-.20)/.18));covered.vertex_groups[n].add([v.index],1-t,'REPLACE');covered.vertex_groups[n+'Tip'].add([v.index],t,'REPLACE')
  for i in range(13):
   proximal=i<5;base=(side*(.105+i*.027),-.090+i*.009,.042);tip=(side*(.27+i*.031),.165+i*.012-abs(i-7)*.005,-.018)
   final_leaf('Closed layered raven flight feather',base,tip,.029,(.040+i*.0007,.046+i*.0007,.053+i*.0007),n if proximal else n+'Tip',thick=.0024,rows=8)
  for i in range(9):final_leaf('Raven cupped covert feather',(side*(.10+i*.032),-.10+i*.008,.060),(side*(.23+i*.035),.055+i*.009,.025),.026,(.048,.055,.061),n if i<5 else n+'Tip',thick=.0028,rows=4)
  for i in range(6):final_leaf('Raven leading edge covert',(side*(.10+i*.075),-.108+i*.018,.070),(side*(.15+i*.075),.035+i*.02,.055),.034,(.042,.048,.053),n if i<3 else n+'Tip',thick=.003,rows=5)
  n='leg0'+('L' if side<0 else 'R');hip=(side*.06,.08,-.065);knee=(side*.08,.13,-.12);foot=(side*.088,.060,-.23);joint(n,hip,knee);joint(n+'Lower',knee,foot,n)
  final_line('Raven feathered thigh',[hip,knee],[.027,.017],(.027,.033,.039),.8,n,sides=16)
  final_line('Raven scaled tarsus',[knee,foot],[.008,.006],(.076,.066,.048),.75,n+'Lower',True,12)
  for j in range(3):
   toe=(side*.088+(j-1)*.026,-.019+abs(j-1)*.006,-.24);final_line('Raven grasping toe',[foot,toe,(toe[0],toe[1]-.012,-.233)],[.005,.003,.0005],(.065,.056,.040),.58,n+'Lower',True,8)
  final_line('Raven rear hallux',[foot,(side*.075,.101,-.24),(side*.075,.12,-.235)],[.004,.003,.0005],(.060,.050,.036),.53,n+'Lower',True,8)
  for i in range(5):final_leaf('Raven throat hackle',(side*.018,-.248+i*.017,.01+i*.006),(side*.045,-.235+i*.018,-.02+i*.006),.009,(.034,.039,.044),'head',thick=.0015,rows=4,sides=6)

def build_serpent():
 global rootz
 rootz=.10;cobra=kind=='cobra';final_materials(kind,True);c=(.26,.22,.094) if cobra else (.13,.22,.083);pts=[];sections=[]
 for i in range(97):
  t=i/96;y=-.82+t*1.85;x=sin(t*pi*2.6)*.14;z=.060+(.48*(max(0,1-t/.27)**1.20) if cobra else 0);r=.065*sin(pi*(.05+t*.92))**.70
  # The hood is part of the continuous closed neck, with an actual belly.
  hood=sin(pi*max(0,min(1,t/.30)))**1.4*.142 if cobra and t<.30 else 0
  pts.append(Vector((x,y,z)));sections.append((x,y,z,r+hood,r*.76))
 o=final_loft('Continuous cobra body and solid hood' if cobra else 'Continuous serpentine body',sections,c,.7,attach=False,sides=32,sub=1,angular=.93)
 for i in range(12):joint('spine'+str(i),pts[i*8],pts[min(96,(i+1)*8)],'body' if i==0 else 'spine'+str(i-1));o.vertex_groups.new(name='spine'+str(i))
 for v in o.data.vertices:
  t=max(0,min(11.999,(v.co.y+.82)/1.85*12));a=int(t);fraction=t-a;o.vertex_groups['spine'+str(a)].add([v.index],1-fraction if a<11 else 1,'REPLACE')
  if a<11:o.vertex_groups['spine'+str(a+1)].add([v.index],fraction,'REPLACE')
 for poly in o.data.polygons:
  for li in poly.loop_indices:
   q=o.data.vertices[o.data.loops[li].vertex_index].co;i=max(0,min(96,round((q.y+.82)/1.85*96)));p=pts[i];belly=q.z<p.z-.015;pattern=.84+.16*sin(q.y*31+q.x*22)**2
   color=(.40,.32,.17) if belly else tuple(v*pattern for v in c)
   o.data.color_attributes['Color'].data[li].color=(*color,1)
 objects.append(o);hx,hy,hz=pts[0];joint('head',(hx,hy+.035,hz),(hx,hy-.12,hz),'spine0')
 head=final_loft('Serpent brow cheek and cranial shield',[(hx,hy-.223,hz-.006,.023,.017),(hx,hy-.177,hz+.002,.048,.027),(hx,hy-.085,hz+.015,.086,.046),(hx,hy-.015,hz+.008,.070,.040),(hx,hy+.042,hz,.018,.015)],c,.63,'head',sub=4,angular=.72)
 final_eye_pair(head,[(s*.080,hy-.08,hz+.031) for s in [-1,1]],.011,(.23,.13,.020))
 joint('jaw',(hx,hy-.013,hz-.024),(hx,hy-.16,hz-.035),'head')
 final_loft('Serpent lower mandible',[(hx,hy-.218,hz-.033,.018,.004),(hx,hy-.145,hz-.033,.052,.012),(hx,hy-.048,hz-.026,.071,.016),(hx,hy+.005,hz-.024,.032,.009)],(.21,.17,.075),.70,'jaw',sub=3,sides=24)
 final_loft('Lower serpent oral lining',[(hx,hy-.211,hz-.024,.015,.001),(hx,hy-.144,hz-.017,.045,.002),(hx,hy-.049,hz-.007,.054,.003)],(.030,.010,.005),.87,'jaw',sub=2,sides=20,fine=True)
 final_loft('Dark serpent palate',[(hx,hy-.202,hz-.025,.019,.001),(hx,hy-.10,hz-.034,.060,.002),(hx,hy-.030,hz-.032,.050,.002)],(.023,.008,.004),.89,'head',sub=2,sides=16,fine=True)
 for side in [-1,1]:
  final_line('Serpent lip seam',[(side*.067,hy-.030,hz-.015),(side*.059,hy-.112,hz-.025),(side*.024,hy-.217,hz-.026)],[.0015]*3,(.045,.033,.014),.80,'head',True,6)
  final_orb('Serpent nostril',(side*.038,hy-.195,hz+.007),(.005,.008,.002),(.020,.014,.005),.87,'head',True,12,6)
  fang='fang'+('L' if side<0 else 'R');joint(fang,(side*.040,hy-.12,hz-.016),(side*.035,hy-.085,hz-.013),'head')
  final_line('Folding serpent fang',[(side*.040,hy-.12,hz-.016),(side*.035,hy-.093,hz-.016),(side*.032,hy-.085,hz-.011)],[.004,.0025,.0003],(.80,.74,.50),.51,fang,True,10)
 joint('tongue',(hx,hy-.14,hz-.035),(hx,hy-.22,hz-.042),'jaw')
 final_line('Serpent tongue stem',[(0,hy-.16,hz-.035),(0,hy-.225,hz-.04)],[.0025,.0016],(.17,.036,.021),.57,'tongue',True,8)
 for side in [-1,1]:final_line('Forked tongue',[(0,hy-.225,hz-.04),(side*.010,hy-.247,hz-.041)],[.0016,.0001],(.16,.03,.014),.57,'tongue',True,6)


def refine_horse_head():
 # Kept separate from the torso remesh so the eye sockets, ear rims, lips and
 # nasal planes survive decimation and remain rigidly attached to the skull.
 final_materials('horse');joint('head',(0,-.38,.95),(0,-.69,1.25))
 head=final_loft('Horse cranium cheek nasal bridge and muzzle',[(0,-.960,1.155,.050,.050),(0,-.913,1.170,.096,.072),(0,-.835,1.202,.085,.083),(0,-.742,1.285,.071,.110),(0,-.635,1.365,.112,.135),(0,-.535,1.403,.090,.120),(0,-.464,1.372,.032,.044)],(.31,.185,.084),.86,'head',sub=4,sides=28,angular=.78)
 final_eye_pair(head,[(s*.104,-.635,1.396) for s in [-1,1]],.024,(.048,.030,.012))
 for side in [-1,1]:
  final_leaf('Horse cupped pinna',(side*.070,-.52,1.455),(side*.089,-.49,1.665),.033,(.25,.137,.052),'head',thick=.013,rows=9,sides=12)
  final_leaf('Recessed equine ear interior',(side*.071,-.532,1.474),(side*.087,-.499,1.643),.021,(.090,.046,.023),'head',thick=.002,rows=8,sides=8,fine=True)
  final_orb('Horse fitted nasal wing',(side*.079,-.917,1.185),(.026,.034,.020),(.16,.077,.025),.85,'head',True,20,12)
  final_orb('Horse recessed nostril',(side*.088,-.940,1.19),(.015,.009,.011),(.010,.008,.005),.90,'head',True,20,10)
  final_line('Equine upper lip crease',[(side*.081,-.904,1.142),(side*.07,-.946,1.139),(0,-.960,1.143)],[.0024]*3,(.067,.031,.013),.89,'head',True,8)
  final_line('Equine cheek ridge',[(side*.098,-.565,1.398),(side*.115,-.622,1.363),(side*.088,-.705,1.284)],[.009,.010,.004],(.27,.153,.066),.90,'head',sides=10)
 # Distinct forelock instead of a cylindrical crest across the entire face.
 for i in range(9):
  x=(i-4)*.009;final_line('Tapered equine forelock',[(x,-.49,1.48),(x*1.12,-.555,1.468),(x*.8,-.598,1.418)],[.011,.009,.0004],(.052,.033,.017),.97,'head',sides=8)
 for i in range(11):
  z=1.40-i*.025;y=-.48+i*.012;final_line('Combed equine mane',[(-.020,y,z),(-.03,y+.025,z-.025),(-.018,y+.036,z-.07)],[.013,.009,.0005],(.069,.040,.018),.96,'head',sides=7)


def pose_final(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION';k=sin(pi*u);death=min(1,u/.78)
 def rot(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 def move(v):p.location=p.bone.matrix_local.to_3x3().inverted()@Vector(v)
 if kind in ['bee','raven']:
  side=-1 if 'L' in n else 1
  if n=='body':
   if clip in ['idle','walk']:move((0,0,sin(phase)*.006))
   elif clip=='attack':move((0,-k*.065,0));rot((1,0,0),k*.10)
   elif clip=='hit':rot((1,0,0),k*.10)
   elif clip=='death':rot((0,1,0),death*.65)
  if n.startswith('wing'):
   distal=n.endswith('Tip');hind='Hind' in n
   angle=(sin(phase*(2 if clip=='walk' else 1)-( .55 if distal else 0)+(.15 if hind else 0))*(.32 if distal else .62)) if clip in ['idle','walk'] else (-death*(.4 if distal else .75)) if clip=='death' else k*(.20 if distal else -.55)
   rot((0,0,1) if clip=='death' else (0,1,0),angle*-side)
  if n.startswith('leg'):
   rot((1,0,0),death*.65 if clip=='death' else k*.25 if clip=='attack' else sin(phase+side*.8)*.06)
  if n.startswith('antenna'):rot((0,0,1),sin(phase+side)*side*.06 if clip in ['idle','walk'] else k*side*.10)
  if n.startswith('jaw'):rot((1,0,0) if kind=='raven' else (0,0,1),k*(.45 if kind=='raven' else side*.28) if clip=='attack' else 0)
  if n=='head':rot((1,0,0),-k*.15 if clip=='attack' else sin(phase)*.025 if clip in ['idle','walk'] else death*.08 if clip=='death' else 0)
  if n=='tail0':rot((0,0,1),sin(phase)*.05 if clip in ['idle','walk'] else k*.08)
 else:
  def flatten_spine(i):
   a,b,_=bones['spine'+str(i)];d=b-a;flat=Vector((d.x,math.copysign(math.hypot(d.y,d.z),d.y),0));return Quaternion().slerp(d.rotation_difference(flat),death)
  if n.startswith('spine'):
   i=int(n[5:]);rot((0,0,1),sin(phase-i*.46)*(.042 if clip=='walk' else .009) if clip in ['idle','walk'] else death*.025*sin(i*.5) if clip=='death' else k*.025*cos(i*.6))
   if clip=='death' and kind=='cobra':
    absolute=flatten_spine(i);parent=flatten_spine(i-1) if i else Quaternion();rest=p.bone.matrix_local.to_quaternion();p.rotation_quaternion=rest.inverted()@parent.inverted()@absolute@rest
  if n=='body':
   if clip=='attack':move((0,-k*.12,0))
  if n=='head':rot((1,0,0),-k*.12 if clip=='attack' else death*.10 if clip=='death' else 0)
  if n=='head' and clip=='death' and kind=='cobra':
   rest=p.bone.matrix_local.to_quaternion();p.rotation_quaternion=rest.inverted()@flatten_spine(0).inverted()@rest
  if n=='jaw':rot((1,0,0),k*.48 if clip=='attack' else 0)
  if n.startswith('fang'):rot((1,0,0),-k*1.45 if clip=='attack' else 0)
  if n=='tongue':rot((0,0,1),k*.10 if clip=='attack' else 0)

HORSE_LEGS={}
def pose_horse(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION';k=sin(pi*u);death=min(1,u/.78)
 def rot(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 bob=sin(phase*2)*.004 if clip in ['idle','walk'] else 0
 if n=='body':
  p.location=p.bone.matrix_local.to_3x3().inverted()@Vector((0,-k*.024 if clip=='attack' else 0,bob))
  if clip=='death':rot((0,1,0),death*1.38)
 if n=='head':rot((1,0,0),sin(phase*2)*.025 if clip in ['idle','walk'] else -k*.09 if clip=='attack' else death*.16 if clip=='death' else k*.09)
 if n.startswith('tail'):rot((0,0,1),sin(phase-int(n[-1])*.6)*.07 if clip in ['idle','walk'] else death*.08 if clip=='death' else k*.05)
 for leg,(a,b,c) in HORSE_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  offset=Vector((0,0,-bob));q=(phase+(pi if leg in ['frontR','hindL'] else 0))%math.tau
  if clip=='walk':
   if q<pi:offset+=Vector((0,.08-.16*q/pi,0))
   else:offset+=Vector((0,-.08+.16*(q-pi)/pi,sin(q-pi)*.075))
  if clip=='attack' and leg.startswith('front'):offset+=Vector((0,-k*.22,k*.22))
  if clip=='attack':offset.y+=k*.024
  if clip=='death':rot((1,0,0),death*(.55 if n==leg else -.85 if n.endswith('Lower') else .30));return
  target=c+offset;d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist));along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along))
  bend=b-a-direction*(b-a).dot(direction)
  if bend.length<.00001:bend=Vector((0,1 if leg.startswith('front') else -1,0))
  bend.normalize();knee=a+direction*along+bend*height;upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee);rest=p.bone.matrix_local.to_quaternion();world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted();p.rotation_quaternion=rest.inverted()@world@rest
