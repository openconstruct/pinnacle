"""Original ground beetle: paired wing covers, digging tibiae and cutting jaws."""
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree
BEETLE_LEGS={}

def build_beetle():
 global BEETLE_LEGS,rootz
 BEETLE_LEGS={};rootz=.26
 shell=mat('creature_chitin_beetle',(.095,.123,.042),.08,.54);shell['beetleSkin']=True
 fine=mat('creature_anatomical_arthropod_detail_beetle',(.042,.030,.012),0,.71);fine['beetleDetail']=True
 def skin(o,color,rough=.56,bone='body'):
  for poly in o.data.polygons:
   for li in poly.loop_indices:o.data.uv_layers.active.data[li].uv=(rough,0);o.data.color_attributes['Color'].data[li].color=(*color,1)
  return bind(o,bone)
 def orb(name,p,s,color,rough=.56,bone='body',material=shell,segments=16,rings=8):return skin(sphere(name,p,s,material,c=color,segments=segments,rings=rings),color,rough,bone)
 def line(name,p,r,color,rough=.56,bone='body',material=shell,sides=12):return skin(tube(name,p,r,material,c=color,sides=sides),color,rough,bone)
 def loft(name,sections,color,rough,bone,angular=False):
  v=[];f=[];sides=32
  for j in range(len(sections)-1):
   a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
   for sub in range(3):
    t=sub/3;y,z,rx,rz=[.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(4)]
    for i in range(sides):
     theta=i*math.tau/sides;cx=cos(theta);cz=sin(theta)
     if angular:cx=math.copysign(abs(cx)**.66,cx);cz=math.copysign(abs(cz)**.82,cz)
     v.append((cx*max(.002,rx),y,z+cz*max(.002,rz)))
  y,z,rx,rz=sections[-1]
  for i in range(sides):a=i*math.tau/sides;v.append((cos(a)*rx,y,z+sin(a)*rz))
  rings=len(v)//sides
  for row in range(rings-1):
   for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,a+sides,b+sides,b))
  f.extend([tuple(range(sides)),tuple(reversed(range((rings-1)*sides,rings*sides)))])
  return skin(mesh(name,v,f,shell,c=color,smooth=True),color,rough,bone)
 joint('head',(0,-.28,.259),(0,-.46,.259))
 head=loft('Angular beetle head shield',[(-.55,.255,.054,.035),(-.50,.266,.105,.052),(-.414,.271,.123,.064),(-.337,.264,.116,.060),(-.284,.257,.055,.035)],(.093,.107,.036),.58,'head',True)
 pronotum=loft('Broad protective beetle pronotum',[(-.323,.271,.06,.04),(-.279,.285,.165,.078),(-.17,.294,.204,.097),(-.065,.284,.192,.086),(-.025,.275,.124,.053)],(.096,.124,.041),.55,'body',True)
 # Low ventral abdomen and five sternites remain beneath the separate covers.
 loft('Beetle abdominal underside',[(-.033,.25,.092,.04),(.12,.239,.194,.066),(.33,.245,.218,.075),(.53,.233,.165,.065),(.669,.222,.040,.023)],(.046,.044,.019),.79,'body')
 for i in range(5):
  y=.06+i*.104;line('Recessed beetle sternite seam',[(-.15,y,.205),(0,y,.175),(.15,y,.205)],[.0025]*3,(.032,.025,.010),.83,'body',fine,6)
 loft('Inset beetle shoulder collar',[(-.075,.26,.126,.04),(-.005,.31,.17,.059),(.065,.30,.18,.08)],(.055,.063,.019),.75,'body')
 # Two closed, gently domed covers with a real central gap and shallow striae.
 coverSections=[(-.085,.146,.273,.088),(.048,.222,.288,.161),(.197,.247,.287,.187),(.368,.231,.277,.176),(.513,.177,.264,.138),(.626,.097,.245,.080),(.686,.008,.229,.016)]
 for side in [-1,1]:
  cover='elytraL' if side<0 else 'elytraR';joint(cover,(side*.035,-.025,.293),(side*.035,.25,.293))
  v=[];f=[];steps=20;rows=[]
  # Smooth interpolation keeps the shell silhouette continuous between stations.
  for j in range(len(coverSections)-1):
   a=coverSections[max(0,j-1)];b=coverSections[j];c=coverSections[j+1];d=coverSections[min(len(coverSections)-1,j+2)]
   for sub in range(3):
    t=sub/3;rows.append([.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(4)])
  rows.append(coverSections[-1]);stride=steps+1
  for inner in [False,True]:
   for y,w,z,h in rows:
    for i in range(stride):
     a=i/steps*pi*.5;x=.004+max(.004,w)*sin(a);zz=z+max(.008,h)*cos(a)
     # Longitudinal channels are cut into the geometry, fading at the shell rim.
     channel=max(0,cos(a*18))**14*sin(a*2)**.7
     zz-=channel*.0025
     if inner:zz-=.009;x=max(.004,x-.004*sin(a))
     v.append((side*x,y,zz))
  layer=len(rows)*stride
  for inner in [0,1]:
   for row in range(len(rows)-1):
    for i in range(steps):
     a=inner*layer+row*stride+i;b=a+1;face=(a,b,b+stride,a+stride)
     f.append(tuple(reversed(face)) if (side<0)^bool(inner) else face)
  # Close the center/rim and both end stations; recalc ensures consistent normals.
  for row in range(len(rows)-1):
   for i in [0,steps]:a=row*stride+i;b=a+stride;f.append((a,b,b+layer,a+layer))
  for row in [0,len(rows)-1]:
   for i in range(steps):a=row*stride+i;f.append((a,a+1,a+1+layer,a+layer))
  o=skin(mesh('Striated closed beetle wing cover',v,f,shell,c=(.118,.149,.049),smooth=True),(.118,.149,.049),.48,cover)
  import bmesh
  bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
  for poly in o.data.polygons:
   for li in poly.loop_indices:
    index=o.data.loops[li].vertex_index;q=o.data.vertices[index].co;a=(index%stride)/steps*pi*.5
    stripe=max(0,cos(a*18))**10*sin(a*2)**.6;edge=sin(a)**12;shade=1-stripe*.14-edge*.20+.028*sin(q.y*89+q.x*107)
    o.data.color_attributes['Color'].data[li].color=(.118*shade,.149*shade,.049*shade,1)
  # Fine lateral lip accent follows the same sampled cover surface.
  line('Beetle elytral rim',[(side*(.004+w),y,z-.002) for y,w,z,h in rows],[.0023]*len(rows),(.092,.103,.030),.62,cover,sides=6)
 # Narrow dark seam at the base of the gap belongs to the underbody, not a rib.
 line('Recessed elytral suture',[(0,-.026,.361),(0,.17,.391),(0,.35,.372),(0,.54,.297),(0,.67,.235)],[.003]*5,(.030,.026,.012),.83,'body',fine,6)
 head.data.update();surface=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 # Fitted lateral eye caps, low clypeal ridge and separate broad jaw hinges.
 for side in [-1,1]:
  p,n,_,_=surface.find_nearest(Vector((side*.116,-.415,.294)));t=n.cross(Vector((0,0,1))).normalized();up=n.cross(t).normalized();orientation=Matrix((t,up,n)).transposed().to_euler()
  eye=orb('Fitted compound beetle eye',p-n*.002,(.026,.034,.011),(.012,.011,.006),.25,'head',fine,24,12);eye.rotation_euler=orientation
  for poly in eye.data.polygons:poly.use_smooth=False
  rim=[]
  for i in range(17):
   q=p+t*cos(i*math.tau/16)*.026+up*sin(i*math.tau/16)*.034;hit,normal,_,_=surface.find_nearest(q);rim.append(hit+normal*.001)
  line('Beetle orbital socket',rim,[.0018]*len(rim),(.055,.055,.021),.69,'head',fine,6)
  pts=[]
  for i in range(12):
   y=-.505+i*.012;hit,n,_,_=surface.ray_cast(Vector((side*.050,y,.50)),Vector((0,0,-1)));pts.append(hit+n*.0017)
  line('Beetle supra-antennal ridge',pts,[.0018]*len(pts),(.113,.133,.037),.64,'head',sides=6)
  jaw='mandibleL' if side<0 else 'mandibleR';a=Vector((side*.070,-.524,.239));joint(jaw,a,(side*.08,-.69,.229),'head')
  o=line('Broad beetle cutting mandible',[a,(side*.136,-.588,.230),(side*.13,-.652,.226),(side*.070,-.714,.233),(side*.058,-.713,.234)],[.022,.037,.028,.009,.001],(.079,.056,.021),.39,jaw,fine,16)
  for q in o.data.vertices:q.co.z=.236+(q.co.z-.236)*.49
  for j in range(4):
   p=Vector((side*(.115-j*.013),-.614-j*.023,.231));line('Beetle cutting tooth',[p,p+Vector((-side*.021,-.004,0))],[.008-j*.0012,.0005],(.182,.125,.041),.39,jaw,fine,8)
  antenna='antennaL' if side<0 else 'antennaR';a=Vector((side*.082,-.480,.283));b=Vector((side*.178,-.583,.333));c=Vector((side*.212,-.727,.308))
  joint(antenna,a,b,'head');joint(antenna+'Tip',b,c,antenna)
  line('Beetle segmented antennal scape',[a,a.lerp(b,.25),b],[.010,.012,.006],(.096,.082,.029),.61,antenna,sides=12)
  line('Beetle antennal funiculus',[b,b.lerp(c,.45),c],[.006,.009,.003],(.082,.064,.023),.67,antenna+'Tip',sides=12)
  for j in range(5):orb('Antennal bead',b.lerp(c,.12+j*.14),(.008,.010,.008),(.107,.09,.031),.67,antenna+'Tip',segments=10,rings=6)
  for j in range(3):orb('Flattened lamellate antennal club',c+Vector((side*.003,-j*.014,0)),(.018-j*.002,.009,.009),(.119,.10,.031),.65,antenna+'Tip',segments=12,rings=6)
  # Robust first pair digs; the middle/hind pair propel the broad heavy shell.
  for i in range(3):
   hip=Vector((side*.147,-.15+i*.18,.245));knee=Vector((side*(.37 if i!=1 else .41),-.15+i*.18+(i-1)*.15,.338));ankle=Vector((side*(.54 if i!=1 else .59),-.15+i*.18+(i-1)*.28,.041));tip=ankle+Vector((side*.052,(i-1)*.037,-.024));leg='leg'+str(i)+('L' if side<0 else 'R')
   joint(leg,hip,knee);joint(leg+'Lower',knee,ankle,leg);joint(leg+'Foot',ankle,tip,leg+'Lower');BEETLE_LEGS[leg]=(hip,knee,ankle,tip,i,side)
   line('Beetle coxa and muscular femur',[hip,hip.lerp(knee,.18),hip.lerp(knee,.45),hip.lerp(knee,.77),knee],[.025,.038,.040,.026,.018],(.080,.090,.028),.60,leg,sides=16)
   o=line('Flattened digging tibia' if i==0 else 'Tapered beetle tibia',[knee,knee.lerp(ankle,.24),knee.lerp(ankle,.65),ankle],[.019,.033 if i==0 else .024,.024 if i==0 else .014,.006],(.082,.065,.021),.66,leg+'Lower',sides=16)
   if i==0:
    for q in o.data.vertices:q.co.y=knee.lerp(ankle,max(0,min(1,(q.co-knee).dot(ankle-knee)/(ankle-knee).length_squared))).y+(q.co.y-knee.lerp(ankle,max(0,min(1,(q.co-knee).dot(ankle-knee)/(ankle-knee).length_squared))).y)*.65
    for j in range(4):
     p=knee.lerp(ankle,.28+j*.14);line('Digging tibial tooth',[p,p+Vector((side*.044,0,.003))],[.011-j*.0015,.0005],(.138,.106,.035),.44,leg+'Lower',fine,8)
   orb('Beetle patellar joint',knee,(.024,.025,.022),(.098,.096,.030),.58,leg,segments=12,rings=8)
   line('Beetle articulated tarsus',[ankle,ankle.lerp(tip,.30),ankle.lerp(tip,.70),tip],[.006,.009,.005,.0028],(.054,.045,.016),.76,leg+'Foot',sides=10)
   for j in [-1,1]:line('Beetle paired hooked claw',[tip+Vector((j*.003,0,0)),tip+Vector((j*.004,-.012,-.010))],[.002,.0003],(.127,.087,.027),.42,leg+'Foot',fine,6)
   for j in range(5):
    p=knee.lerp(ankle,.20+j*.13);line('Beetle tibial tactile seta',[p,p+Vector((side*.010,0,.003))],[.0008,.0001],(.21,.166,.072),.92,leg+'Lower',fine,3)

def pose_beetle(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION'
 def rotation(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 k=sin(pi*u);death=min(1,u/.75);move=Vector((0,0,0))
 if clip=='walk':move.z=cos(phase*2)*.001
 if clip=='idle':move.z=sin(phase)*.0006
 if clip=='attack':move=Vector((0,-k*.073,-k*.007))
 if clip=='hit':move=Vector((0,k*.025,0))
 if n=='body':
  p.location=p.bone.matrix_local.to_3x3().inverted()@move
  if clip=='death':rotation((0,1,0),death*.04)
 if n=='head':rotation((1,0,0),k*.05 if clip=='attack' else death*.07 if clip=='death' else sin(phase)*.009)
 if n.startswith('elytra'):rotation((0,1,0),(1 if n=='elytraL' else -1)*(death*.024 if clip=='death' else 0))
 if n.startswith('mandible'):
  side=-1 if n=='mandibleL' else 1;rotation((0,0,1),-side*(k*.40 if clip=='attack' else death*.30 if clip=='death' else sin(phase)*.016))
 if n.startswith('antenna'):
  side=-1 if n.startswith('antennaL') else 1;rotation((0,0,1),side*(-death*.24 if clip=='death' else -k*.16 if clip=='attack' else sin(phase+side*.7+(1 if n.endswith('Tip') else 0))*(.10 if n.endswith('Tip') else .04)))
 for leg,(a,b,c,tip,index,side) in BEETLE_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  angle=phase+(pi if (index+(side>0))%2 else 0);delta=Vector((0,0,0))
  if clip=='walk':delta=Vector((0,sin(angle)*.034,max(0,-cos(angle))*.037))
  target=c+delta-move
  if clip=='death':target=c.lerp(a+Vector((side*.14,(index-1)*.02,-.085)),death)
  d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist));along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along));bend=Vector((0,0,1))-direction*direction.z;bend.normalize()
  if clip=='death':bend=Quaternion(direction,side*death*math.pi/2)@bend
  knee=a+direction*along+bend*height;upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee);rest=p.bone.matrix_local.to_quaternion();world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted();p.rotation_quaternion=rest.inverted()@world@rest
