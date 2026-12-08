"""Original scorpion armour, articulated chelae, jointed tail and planted gait."""
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree
SCORPION_LEGS={}

def build_scorpion():
 global SCORPION_LEGS,rootz
 SCORPION_LEGS={};rootz=.19
 shell=mat('creature_chitin_scorpion',(.20,.16,.067),0,.54);shell['scorpionSkin']=True
 fine=mat('creature_anatomical_arthropod_detail_scorpion',(.09,.054,.023),0,.75);fine['scorpionDetail']=True
 def skin(o,color,rough=.54,bone='body',material=shell):
  for poly in o.data.polygons:
   for li in poly.loop_indices:o.data.uv_layers.active.data[li].uv=(rough,0);o.data.color_attributes['Color'].data[li].color=(*color,1)
  return bind(o,bone)
 def line(name,pts,radii,color,rough=.54,bone='body',material=shell,sides=12):return skin(tube(name,pts,radii,material,c=color,sides=sides),color,rough,bone,material)
 def orb(name,p,s,color,rough=.54,bone='body',material=shell,segments=16,rings=8):return skin(sphere(name,p,s,material,c=color,segments=segments,rings=rings),color,rough,bone,material)
 def plate(name,a,b,width,depth,color,rough=.54,bone='body',offset=0):
  a=Vector(a);b=Vector(b);axis=(b-a).normalized();x=axis.cross(Vector((0,0,1)))
  if x.length<.01:x=axis.cross(Vector((0,1,0)))
  x.normalize();z=x.cross(axis).normalized();v=[];f=[];sides=24
  profile=[(0,.94),(.09,.99),(.25,1),(.72,.985),(.91,.96),(1,.93)] if name.startswith('Overlapping') else [(0,.68),(.09,.94),(.25,1),(.72,.97),(.91,.86),(1,.64)]
  for t,r in profile:
   for j in range(sides):
    angle=j*math.tau/sides;cx=math.copysign(abs(cos(angle))**.73,cos(angle));cz=math.copysign(abs(sin(angle))**.78,sin(angle));cz=max(-.80,cz)
    p=a.lerp(b,t)+x*cx*width*r+z*(cz*depth*r+offset);v.append(p)
  for row in range(5):
   for j in range(sides):q=row*sides+j;k=row*sides+(j+1)%sides;f.append((q,k,k+sides,q+sides))
  f.extend([tuple(reversed(range(sides))),tuple(range(5*sides,6*sides))]);o=skin(mesh(name,v,f,shell,c=color,smooth=True),color,rough,bone)
  for poly in o.data.polygons:
   for li in poly.loop_indices:
    index=o.data.loops[li].vertex_index;angle=(index%sides)*math.tau/sides;ridge=max(0,sin(angle))**10;shade=1+ridge*.09+.025*sin(v[index].x*80+v[index].y*73)
    o.data.color_attributes['Color'].data[li].color=(*[min(1,c*shade) for c in color],1)
  return o
 # A low shield, flattened belly and overlapping dorsal tergites replace an egg.
 joint('head',(0,-.08,.19),(0,-.22,.19))
 head=plate('Angular scorpion prosoma',(0,-.30,.195),(0,.013,.19),.127,.057,(.19,.15,.058),.60,'head')
 # Shape the shield's front corners and central groove directly in its surface.
 for v in head.data.vertices:
  t=max(0,min(1,(-v.co.y-.10)/.20));v.co.x*=1-t*.29
  if v.co.z>.20:v.co.z-=.007*math.exp(-(v.co.x/.023)**2-((v.co.y+.14)/.055)**2)
 head.data.update();surface=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 plate('Continuous abdominal underside',(0,-.006,.165),(0,.35,.17),.101,.047,(.090,.075,.035),.78)
 for i in range(7):
  y=.01+i*.047;w=.119-.011*abs(i-2);z=.205+.003*sin(i*.6)
  plate('Overlapping scorpion tergite '+str(i),(0,y,z),(0,y+.053,z+.003),w,.022,(.205-i*.005,.159-i*.003,.060),.59)
 # Low dark intersegment membranes sit within the armoured shells.
 line('Mesosoma joint membranes',[(0,.025,.17),(0,.33,.17)],[.08,.066],(.062,.046,.021),.83,'body',fine,16)
 for side in [-1,1]:
  # Two median eyes and six smaller lateral caps are fitted to the shield.
  for j,(x,y,z,r) in enumerate([(.022,-.177,.246,.0085),(.082,-.25,.222,.0048),(.087,-.229,.227,.0045),(.094,-.207,.230,.004)]):
   p,n,_,_=surface.find_nearest(Vector((side*x,y,z)));tangent=n.cross(Vector((0,0,1)))
   if tangent.length<.01:tangent=n.cross(Vector((0,1,0)))
   tangent.normalize();up=n.cross(tangent).normalized();orientation=Matrix((tangent,up,n)).transposed().to_euler()
   cap=orb('Scorpion fitted eye '+str(j),p-n*r*.08,(r,r*.83,r*.36),(.009,.009,.004),.20,'head',fine,16 if j==0 else 12,8 if j==0 else 6);cap.rotation_euler=orientation
   pts=[]
   for k in range(13):
    target=p+tangent*cos(k*math.tau/12)*r+up*sin(k*math.tau/12)*r*.86
    hit,_,_,_=surface.ray_cast(target+n*r*3,-n,r*6);pts.append(hit+n*.0007 if hit is not None else target)
   line('Eye socket rim',pts,[.0012 if j==0 else .0008]*len(pts),(.094,.068,.026),.68,'head',fine,4)
  line('Scorpion cheliceral mouth claw',[(side*.036,-.288,.171),(side*.044,-.321,.146),(side*.025,-.333,.147)],[.012,.010,.0008],(.11,.072,.024),.48,'head',fine,10)
  # Muscular pedipalps carry a broad palm and separate movable claw digit.
  arm='pincerL' if side<0 else 'pincerR';a=Vector((side*.105,-.22,.19));b=Vector((side*.252,-.351,.171));c=Vector((side*.29,-.508,.18))
  joint(arm,a,b);joint(arm+'Lower',b,c,arm);joint(arm+'Hand',c,(side*.29,-.65,.18),arm+'Lower');joint(arm+'Finger',(side*.373,-.635,.18),(side*.39,-.79,.173),arm+'Hand')
  line('Scorpion brachium',[a,a.lerp(b,.30),b],[.032,.036,.022],(.177,.126,.044),.56,arm,sides=16)
  plate('Faceted scorpion forearm',b,c,.024,.023,(.17,.115,.037),.57,arm+'Lower')
  plate('Powerful scorpion chela palm',(side*.295,-.505,.18),(side*.30,-.667,.18),.074,.050,(.205,.153,.066),.58,arm+'Hand')
  orb('Chela articulation',c,(.026,.026,.024),(.068,.046,.019),.82,arm+'Lower',fine,12,6)
  fixed=[(side*.251,-.635,.18),(side*.223,-.715,.177),(side*.232,-.802,.172),(side*.262,-.838,.171)]
  mobile=[(side*.373,-.635,.18),(side*.423,-.713,.18),(side*.391,-.805,.174),(side*.354,-.842,.171)]
  line('Fixed chela finger',fixed,[.023,.020,.012,.0015],(.20,.135,.037),.51,arm+'Hand',sides=16)
  line('Movable chela finger',mobile,[.026,.021,.012,.0015],(.20,.135,.037),.51,arm+'Finger',sides=16)
  for points,group,sign in [(fixed,arm+'Hand',side),(mobile,arm+'Finger',-side)]:
   for j in range(3):
    p=Vector(points[1]).lerp(Vector(points[2]),(j+1)/4)
    line('Chela gripping tooth',[p,p+Vector((sign*.008,0,0))],[.0028,.0006],(.29,.218,.083),.43,group,fine,6)
  for i,y in enumerate([-.19,-.105,-.022,.060]):
   leg='leg'+str(i)+('L' if side<0 else 'R');hip=Vector((side*.098,y,.173));knee=Vector((side*(.28 if i in [0,3] else .34),y+(i-1.5)*.075,.265));ankle=Vector((side*(.46 if i in [0,3] else .49),y+(i-1.5)*.115,.041));tip=ankle+Vector((side*.041,(i-1.5)*.015,-.029))
   joint(leg,hip,knee);joint(leg+'Lower',knee,ankle,leg);joint(leg+'Foot',ankle,tip,leg+'Lower');SCORPION_LEGS[leg]=(hip,knee,ankle,tip,i,side)
   line('Scorpion leg femur',[hip,hip.lerp(knee,.23),hip.lerp(knee,.72),knee],[.021,.027,.018,.014],(.187,.125,.041),.61,leg)
   line('Scorpion tibia',[knee,knee.lerp(ankle,.33),ankle],[.014,.016,.006],(.156,.094,.028),.64,leg+'Lower')
   line('Scorpion articulated foot',[ankle,ankle.lerp(tip,.65),tip],[.006,.007,.0028],(.107,.063,.021),.74,leg+'Foot',sides=10)
   orb('Leg patellar plate',knee,(.017,.018,.019),(.205,.141,.049),.55,leg,segments=12,rings=6)
   for j in [-1,1]:line('Paired scorpion foot claw',[tip+Vector((j*.0025,0,0)),tip+Vector((j*.003,-.010,-.008))],[.0015,.0003],(.16,.105,.039),.45,leg+'Foot',fine,6)
   for j in range(6):
    p=knee.lerp(ankle,.16+j*.12);line('Scorpion leg tactile seta',[p,p+Vector((side*.007,.002,.004))],[.0007,.0001],(.275,.20,.083),.92,leg+'Lower',fine,3)
 # Five armoured metasoma segments form the curve, including their joint seams.
 path=[(0,.345,.185),(0,.445,.237),(0,.543,.333),(0,.554,.455),(0,.461,.576),(0,.304,.646)]
 for i,(a,b) in enumerate(zip(path,path[1:])):
  name='tail'+str(i);joint(name,a,b,'body' if i==0 else 'tail'+str(i-1));w=.043-i*.003
  plate('Metasoma armour '+str(i),a,b,w,w*.82,(.217-i*.010,.161-i*.008,.054-i*.002),.53,name)
  orb('Metasoma joint membrane',a,(w*.72,)*3,(.066,.046,.016),.82,name,fine,12,6)
  # Two longitudinal carinae remain part of the same finish batch.
  a=Vector(a);b=Vector(b)
  for side in [-1,1]:line('Tail carina',[a+Vector((side*w*.65,0,w*.56)),a.lerp(b,.5)+Vector((side*w*.80,0,w*.70)),b+Vector((side*w*.56,0,w*.45))],[.0025,.003,.0018],(.27,.20,.066),.58,name,sides=6)
 orb('Sculpted venom vesicle',(0,.263,.650),(.036,.049,.033),(.192,.122,.033),.50,'tail4',segments=24,rings=12)
 line('Recurved scorpion aculeus',[(0,.247,.670),(0,.209,.668),(0,.173,.633),(0,.169,.580),(0,.184,.550)],[.017,.014,.010,.005,.0005],(.046,.028,.009),.32,'tail4',fine,16)

def pose_scorpion(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION'
 def rotation(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 k=sin(pi*u);death=min(1,u/.75);move=Vector((0,0,0))
 if clip=='walk':move.z=cos(phase*2)*.001
 if clip=='idle':move.z=sin(phase)*.0008
 if clip=='attack':move=Vector((0,-k*.036,-k*.008))
 if clip=='hit':move=Vector((0,k*.025,0))
 if n=='body':
  p.location=p.bone.matrix_local.to_3x3().inverted()@move
  if clip=='death':rotation((0,1,0),death*.12)
 if n.startswith('tail'):
  i=int(n[-1]);angle=sin(phase-i*.25)*.018 if clip in ['idle','walk'] else k*[.43,.23,.14,-.04,-.07][i] if clip=='attack' else death*[1.10,.20,-.12,-.13,-.13][i] if clip=='death' else -k*.05
  rotation((1,0,0),angle)
 if n.startswith('pincer'):
  side=-1 if n.startswith('pincerL') else 1
  if n.endswith('Finger'):angle=-side*(k*.48 if clip=='attack' else death*.43 if clip=='death' else sin(phase)*.022)
  elif n.endswith('Hand'):angle=side*(k*.05 if clip=='attack' else death*.15 if clip=='death' else sin(phase)*.016)
  elif n.endswith('Lower'):angle=-side*(k*.18 if clip=='attack' else death*.40 if clip=='death' else sin(phase)*.025)
  else:angle=-side*(k*.14 if clip=='attack' else death*.50 if clip=='death' else sin(phase)*.024)
  rotation((0,0,1),angle)
 for leg,(a,b,c,tip,index,side) in SCORPION_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  angle=phase+(pi if (index+(side>0))%2 else 0);delta=Vector((0,0,0))
  if clip=='walk':delta=Vector((0,sin(angle)*.035,max(0,-cos(angle))*.037))
  target=c+delta-move
  if clip=='death':target=c.lerp(a+Vector((side*.12,(index-1.5)*.012,-.06)),death)
  d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist));along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along));bend=Vector((0,0,1))-direction*direction.z;bend.normalize()
  if clip=='death':bend=Quaternion(direction,side*death*math.pi/2)@bend
  knee=a+direction*along+bend*height;upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee);rest=p.bone.matrix_local.to_quaternion();world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted();p.rotation_quaternion=rest.inverted()@world@rest
