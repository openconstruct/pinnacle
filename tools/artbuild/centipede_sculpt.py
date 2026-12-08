"""Original centipede shield/forcipules and world-planted metachronal gait."""
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree
CENTIPEDE_LEGS={};CENTIPEDE_SPINES=[];CENTIPEDE_POSE_CACHE=None

def build_centipede():
 global CENTIPEDE_LEGS,CENTIPEDE_SPINES,CENTIPEDE_POSE_CACHE,rootz
 CENTIPEDE_LEGS={};CENTIPEDE_SPINES=[];CENTIPEDE_POSE_CACHE=None;rootz=.083
 cuticle=mat('creature_chitin_centipede',(.186,.073,.022),0,.57);cuticle['centipedeSkin']=True
 fine=mat('creature_anatomical_arthropod_detail_centipede',(.042,.020,.009),0,.73);fine['centipedeDetail']=True
 def skin(o,color,rough=.57,bone='body'):
  for poly in o.data.polygons:
   for li in poly.loop_indices:o.data.uv_layers.active.data[li].uv=(rough,0);o.data.color_attributes['Color'].data[li].color=(*color,1)
  return bind(o,bone)
 def line(name,p,r,color,rough=.57,bone='body',material=cuticle,sides=8):return skin(tube(name,p,r,material,c=color,sides=sides),color,rough,bone)
 def orb(name,p,s,color,rough=.57,bone='body',material=cuticle,segments=12,rings=6):return skin(sphere(name,p,s,material,c=color,segments=segments,rings=rings),color,rough,bone)
 def loft(name,sections,color,rough,bone,sides=24,sub=1):
  v=[];f=[]
  for j in range(len(sections)-1):
   a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
   for k in range(sub):
    t=k/sub;y,z,rx,rz=[.5*(2*b[q]+(-a[q]+c[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(-a[q]+3*b[q]-3*c[q]+d[q])*t*t*t) for q in range(4)]
    for i in range(sides):
     angle=i*math.tau/sides;cx=math.copysign(abs(cos(angle))**.72,cos(angle));cz=max(-.68,math.copysign(abs(sin(angle))**.80,sin(angle)))
     v.append((cx*max(.002,rx),y,z+cz*max(.002,rz)))
  y,z,rx,rz=sections[-1]
  for i in range(sides):a=i*math.tau/sides;v.append((math.copysign(abs(cos(a))**.72,cos(a))*rx,y,z+max(-.68,math.copysign(abs(sin(a))**.80,sin(a)))*rz))
  rows=len(v)//sides
  for row in range(rows-1):
   for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,a+sides,b+sides,b))
  f.extend([tuple(range(sides)),tuple(reversed(range((rows-1)*sides,rows*sides)))])
  return skin(mesh(name,v,f,cuticle,c=color,smooth=True),color,rough,bone)
 for i in range(17):
  y=-.48+i*.06;a=Vector((0,y,.083));CENTIPEDE_SPINES.append(a);n='spine'+str(i);joint(n,a,a+Vector((0,.06,0)),'body' if i==0 else 'spine'+str(i-1))
  w=.076*(.80+.20*sin(pi*(i+1)/18));z=.080
  o=loft('Overlapping centipede shield '+str(i),[(y-.031,z,w*.91,.026),(y-.023,z,w,.031),(y+.007,z,w*.99,.030),(y+.023,z,w*.94,.028),(y+.034,z-.001,w*.91,.025)],(.190,.076,.021),.55,n,sides=20)
  for poly in o.data.polygons:
   for li in poly.loop_indices:
    q=o.data.vertices[o.data.loops[li].vertex_index].co;top=max(0,min(1,(q.z-z)/.021));edge=(abs(q.x)/w)**6;median=math.exp(-(q.x/.013)**4)*top
    lip=max(0,min(1,(q.y-y-.018)/.016));shade=.92+.12*median-.18*edge-.12*lip+.026*sin(q.x*270+q.y*153)
    o.data.color_attributes['Color'].data[li].color=(.190*shade,.076*shade,.021*shade,1)
    if q.z<z-.009:o.data.uv_layers.active.data[li].uv=(.79,0);o.data.color_attributes['Color'].data[li].color=(.078,.040,.016,1)
  # Dark flexible flanks sit beneath the overlapping dorsal lip.
  line('Intersegment flank membrane',[(-w*.88,y+.025,.071),(0,y+.025,.069),(w*.88,y+.025,.071)],[.003]*3,(.035,.022,.009),.84,n,fine,6)
  for side in [-1,1]:
   leg='leg'+str(i)+('L' if side<0 else 'R');hip=Vector((side*w*.85,y,.070))
   if i==16:
    knee=Vector((side*.108,y+.104,.062));tip=Vector((side*.142,y+.201,.035));joint(leg,hip,knee,n);joint(leg+'Lower',knee,tip,leg)
    line('Ultimate centipede leg femur',[hip,hip.lerp(knee,.25),knee],[.009,.012,.007],(.201,.089,.025),.60,leg,sides=10)
    line('Elongated ultimate leg',[knee,knee.lerp(tip,.35),tip],[.007,.007,.0005],(.140,.051,.016),.65,leg+'Lower',sides=10)
    continue
   sweep=(i/15-.5)*.026;knee=Vector((side*.136,y-.021+sweep,.106));ankle=Vector((side*.218,y+.004+sweep,.023));tip=ankle+Vector((side*.021,.008,-.012))
   joint(leg,hip,knee,n);joint(leg+'Lower',knee,ankle,leg);joint(leg+'Foot',ankle,tip,leg+'Lower');CENTIPEDE_LEGS[leg]=(hip,knee,ankle,tip,i,side)
   line('Centipede coxa and femur',[hip,hip.lerp(knee,.20),knee],[.006,.010,.005],(.172,.063,.018),.60,leg)
   line('Centipede tapering tibia',[knee,knee.lerp(ankle,.24),knee.lerp(ankle,.74),ankle],[.005,.007,.004,.0025],(.139,.046,.014),.65,leg+'Lower')
   line('Articulated centipede tarsus',[ankle,ankle.lerp(tip,.55),tip],[.0025,.003,.0012],(.114,.038,.014),.73,leg+'Foot',sides=6)
   line('Terminal centipede foot claw',[tip,tip+Vector((side*.003,-.004,-.004))],[.0012,.0001],(.186,.092,.032),.42,leg+'Foot',fine,5)
 # Broad cephalic shield carries the eyes/antennae rather than a snout cone.
 joint('head',(0,-.493,.083),(0,-.586,.083),'spine0')
 head=loft('Defined centipede cranial shield',[(-.646,.080,.043,.029),(-.622,.089,.069,.040),(-.576,.092,.081,.046),(-.524,.089,.075,.042),(-.484,.083,.035,.023)],(.235,.105,.033),.58,'head',sides=28,sub=2)
 head.data.update();surface=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 for side in [-1,1]:
  for j in range(4):
   target=Vector((side*(.074-j*.002),-.565-j*.014,.105));p,n,_,_=surface.find_nearest(target);t=n.cross(Vector((0,0,1))).normalized();up=n.cross(t).normalized()
   eye=orb('Fitted centipede lateral ocellus',p-n*.0008,(.0048,.0053,.0018),(.012,.010,.006),.24,'head',fine,12,6);eye.rotation_euler=Matrix((t,up,n)).transposed().to_euler()
  pts=[]
  for i in range(12):
   y=-.624+i*.010;hit,n,_,_=surface.ray_cast(Vector((side*.035,y,.25)),Vector((0,0,-1)));pts.append(hit+n*.0012)
  line('Centipede cranial keel',pts,[.0011]*len(pts),(.270,.137,.043),.64,'head',sides=5)
  fang='forcipuleL' if side<0 else 'forcipuleR';base=Vector((side*.050,-.552,.060));joint(fang,base,(side*.034,-.659,.046),'head')
  line('Muscular centipede venom claw',[base,(side*.074,-.605,.052),(side*.062,-.652,.043),(side*.022,-.672,.041)],[.014,.018,.010,.0004],(.109,.040,.011),.36,fang,fine,12)
  for j in range(2):
   p=Vector((side*(.061-j*.006),-.625-j*.015,.046));line('Forcipular cutting tooth',[p,p+Vector((-side*.010,-.004,0))],[.003,.0002],(.225,.132,.042),.36,fang,fine,6)
  antenna='antennaL' if side<0 else 'antennaR';a=Vector((side*.042,-.628,.106));b=Vector((side*.063,-.725,.127));c=Vector((side*.099,-.825,.115));joint(antenna,a,b,'head');joint(antenna+'Tip',b,c,antenna)
  line('Centipede antennal scape',[a,a.lerp(b,.4),b],[.004,.005,.003],(.212,.103,.030),.62,antenna,sides=8)
  line('Tapered segmented centipede feeler',[b,b.lerp(c,.5),c],[.003,.0035,.0004],(.159,.060,.019),.68,antenna+'Tip',sides=8)
  for j in range(5):orb('Centipede antennal bead',b.lerp(c,.08+j*.17),(.0036,.0043,.0036),(.184,.078,.023),.68,antenna+'Tip',segments=8,rings=4)
 line('Centipede labrum',[(-.025,-.635,.064),(0,-.655,.061),(.025,-.635,.064)],[.003]*3,(.091,.034,.010),.78,'head',fine,6)

def centipede_frames(clip,phase,u):
 global CENTIPEDE_POSE_CACHE
 key=(clip,phase,u)
 if CENTIPEDE_POSE_CACHE and CENTIPEDE_POSE_CACHE[0]==key:return CENTIPEDE_POSE_CACHE[1:]
 k=sin(pi*u);death=min(1,u/.75);move=Vector((0,-k*.060 if clip=='attack' else k*.012 if clip=='hit' else 0,0));frames=[];angles=[];parent=Matrix.Translation(move)
 for i,a in enumerate(CENTIPEDE_SPINES):
  angle=sin(phase-i*.42)*(.019 if clip=='walk' else .007) if clip in ['idle','walk'] else (death*.048 if i>1 else 0) if clip=='death' else k*sin(i*.42)*.008
  parent=parent@Matrix.Translation(a)@Matrix.Rotation(angle,4,'Z')@Matrix.Translation(-a);frames.append(parent.copy());angles.append(angle)
 CENTIPEDE_POSE_CACHE=(key,move,frames,angles);return move,frames,angles

def pose_centipede(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION';move,frames,angles=centipede_frames(clip,phase,u);k=sin(pi*u);death=min(1,u/.75)
 def rotation(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 if n=='body':p.location=p.bone.matrix_local.to_3x3().inverted()@move
 if n.startswith('spine'):rotation((0,0,1),angles[int(n[5:])])
 if n=='head':rotation((1,0,0),k*.025 if clip=='attack' else death*.045 if clip=='death' else 0)
 if n.startswith('forcipule'):
  side=-1 if n=='forcipuleL' else 1;rotation((0,0,1),-side*(k*.18 if clip=='attack' else death*.16 if clip=='death' else sin(phase)*.012))
 if n.startswith('antenna'):
  side=-1 if n.startswith('antennaL') else 1;rotation((0,0,1),side*(-death*.22 if clip=='death' else -k*.12 if clip=='attack' else sin(phase+side*.6+(1 if n.endswith('Tip') else 0))*(.10 if n.endswith('Tip') else .035)))
 if n.startswith('leg16'):
  side=-1 if 'L' in n else 1;rotation((0,0,1),side*(death*.45 if clip=='death' else sin(phase-.8)*.035 if clip in ['idle','walk'] else k*.045));return
 for leg,(a,b,c,tip,index,side) in CENTIPEDE_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  phaseLeg=phase-index*.72+(pi if side>0 else 0);delta=Vector((0,0,0))
  if clip=='walk':delta=Vector((0,sin(phaseLeg)*.018,max(0,-cos(phaseLeg))*.035))
  target=frames[index].inverted()@(c+delta)
  if clip=='death':target=c.lerp(a+Vector((side*.055,.006,-.025)),death)
  d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist));along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along));bend=Vector((0,0,1))-direction*direction.z;bend.normalize()
  if clip=='death':bend=Quaternion(direction,side*death*pi/2)@bend
  knee=a+direction*along+bend*height;upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee);rest=p.bone.matrix_local.to_quaternion();world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted();p.rotation_quaternion=rest.inverted()@world@rest
