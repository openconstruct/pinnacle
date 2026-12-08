"""Original ant: shield head, toothed jaws, elbowed feelers and tripod gait."""
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree
ANT_LEGS={}

def build_ant():
 global ANT_LEGS,rootz
 ANT_LEGS={};rootz=.29
 shell=mat('creature_chitin_ant',(.105,.045,.020),0,.56);shell['antSkin']=True
 fine=mat('creature_anatomical_arthropod_detail_ant',(.035,.016,.009),0,.70);fine['antDetail']=True
 def skin(o,color,rough=.56,bone='body'):
  for poly in o.data.polygons:
   for li in poly.loop_indices:
    o.data.uv_layers.active.data[li].uv=(rough,0);o.data.color_attributes['Color'].data[li].color=(*color,1)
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
     angle=i*math.tau/sides;cx=cos(angle);cz=sin(angle)
     if angular:cx=math.copysign(abs(cx)**.70,cx);cz=math.copysign(abs(cz)**.85,cz)
     x=cx*max(.002,rx);zz=z+cz*max(.002,rz)
     if angular and cz>0:zz-=.004*math.exp(-(x/.021)**2-((y+.45)/.12)**2)
     v.append((x,y,zz))
  y,z,rx,rz=sections[-1]
  for i in range(sides):a=i*math.tau/sides;v.append((cos(a)*rx,y,z+sin(a)*rz))
  rings=len(v)//sides
  for row in range(rings-1):
   for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))])
  # Increasing longitudinal Y needs reversed rings for outward-facing normals.
  o=skin(mesh(name,v,[tuple(reversed(face)) for face in f],shell,c=color,smooth=True),color,rough,bone)
  for poly in o.data.polygons:
   for li in poly.loop_indices:
    q=o.data.vertices[o.data.loops[li].vertex_index].co;shade=.93+.05*sin(q.x*91+q.y*79)+.08*max(0,(q.z-.29)/.13)
    # Thin colour changes follow tergite margins; no floating transverse ribs.
    if bone=='abdomen':shade+=.21*max(0,cos((q.y-.26)*61))**14*max(0,min(1,(q.z-.24)/.06))
    o.data.color_attributes['Color'].data[li].color=(*[c*shade for c in color],1)
  return o
 joint('head',(0,-.23,.29),(0,-.47,.29));joint('abdomen',(0,.17,.29),(0,.38,.32))
 head=loft('Angular ant cranial shield',[(-.604,.278,.064,.041),(-.573,.294,.102,.063),(-.49,.319,.140,.087),(-.365,.322,.151,.095),(-.267,.29,.101,.066),(-.219,.285,.043,.032)],(.128,.051,.023),.57,'head',True)
 loft('Sculpted ant mesosoma',[(-.229,.29,.038,.03),(-.19,.302,.081,.059),(-.104,.317,.096,.076),(-.031,.295,.071,.061),(.052,.287,.079,.057),(.119,.284,.046,.036)],(.107,.039,.016),.61,'body',True)
 # A raised petiole node separates thorax and oval gaster with a visible waist.
 line('Flexible narrow ant waist',[(0,.085,.27),(0,.145,.277),(0,.21,.282)],[.032,.021,.025],(.046,.021,.012),.80)
 orb('Raised petiole node',(0,.147,.305),(.039,.034,.054),(.120,.052,.022),.62,segments=20,rings=12)
 abdomen=loft('Tapered ant gaster',[(.186,.288,.022,.024),(.233,.319,.088,.075),(.322,.335,.146,.121),(.427,.328,.153,.124),(.535,.295,.104,.086),(.601,.270,.044,.037),(.620,.268,.005,.006)],(.069,.025,.011),.51,'abdomen')
 head.data.update();surface=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 # Facial keels and clypeal margin are seated on the shield rather than separate balls.
 for side in [-1,1]:
  pts=[]
  for i in range(15):
   y=-.57+i*.015;hit,n,_,_=surface.ray_cast(Vector((side*.055,y,.60)),Vector((0,0,-1)))
   pts.append(hit+n*.002)
  line('Ant frontal carina',pts,[.002]*len(pts),(.139,.063,.026),.64,'head',sides=6)
  p,n,_,_=surface.find_nearest(Vector((side*.137,-.405,.346)));t=n.cross(Vector((0,0,1))).normalized();up=n.cross(t).normalized();orientation=Matrix((t,up,n)).transposed().to_euler()
  eye=orb('Faceted compound ant eye',p-n*.003,(.035,.043,.012),(.013,.009,.006),.29,'head',fine,24,12);eye.rotation_euler=orientation
  for poly in eye.data.polygons:poly.use_smooth=False
  rim=[]
  for i in range(17):
   q=p+t*cos(i*math.tau/16)*.035+up*sin(i*math.tau/16)*.043
   hit,normal,_,_=surface.find_nearest(q);rim.append(hit+normal*.001)
  line('Compound eye socket',rim,[.002]*len(rim),(.055,.022,.010),.70,'head',fine,6)
  jaw='mandibleL' if side<0 else 'mandibleR';base=Vector((side*.073,-.582,.264));joint(jaw,base,(side*.052,-.728,.247),'head')
  # Broad flattened crescent jaws, each with an inward cutting edge and three teeth.
  line('Articulated ant mandible',[base,(side*.119,-.639,.255),(side*.113,-.709,.246),(side*.061,-.758,.247),(side*.047,-.754,.250)],[.025,.034,.026,.009,.001],(.104,.042,.018),.40,jaw,fine,16)
  # Flatten the vertical profile of each rigid jaw.
  for v in objects[-1].data.vertices:v.co.z=.255+(v.co.z-.255)*.47
  for i in range(3):
   p=Vector((side*(.101-i*.013),-.674-i*.020,.252));line('Ant mandibular tooth',[p,p+Vector((-side*.020,-.009,0))],[.008-i*.0015,.0005],(.160,.078,.027),.40,jaw,fine,8)
  antenna='antennaL' if side<0 else 'antennaR';a=Vector((side*.050,-.547,.354));b=Vector((side*.181,-.653,.425));c=Vector((side*.203,-.853,.401))
  joint(antenna,a,b,'head');joint(antenna+'Tip',b,c,antenna)
  orb('Antennal socket',a,(.017,.015,.013),(.076,.028,.012),.73,'head',fine,12,6)
  line('Elbowed ant scape',[a,a.lerp(b,.30),b],[.012,.013,.007],(.136,.061,.023),.60,antenna,sides=12)
  orb('Antennal elbow',b,(.009,.011,.010),(.054,.020,.009),.78,antenna, fine,12,6)
  line('Ant articulated funiculus',[b,b.lerp(c,.20),b.lerp(c,.75),c],[.007,.009,.007,.003],(.113,.044,.017),.65,antenna+'Tip',sides=12)
  for i in range(7):
   p=b.lerp(c,.13+i*.115);orb('Ant flagellum segment',p,(.008,.010,.008),(.124,.052,.018),.65,antenna+'Tip',segments=10,rings=6)
  for i in range(3):
   hip=Vector((side*.063,-.15+i*.102,.276));knee=Vector((side*(.27 if i!=1 else .32),-.15+i*.102+(i-1)*.17,.361));ankle=Vector((side*(.40 if i!=1 else .46),-.15+i*.102+(i-1)*.29,.041));tip=ankle+Vector((side*.044,(i-1)*.028,-.025));leg='leg'+str(i)+('L' if side<0 else 'R')
   joint(leg,hip,knee);joint(leg+'Lower',knee,ankle,leg);joint(leg+'Foot',ankle,tip,leg+'Lower');ANT_LEGS[leg]=(hip,knee,ankle,tip,i,side)
   line('Ant coxa trochanter femur',[hip,hip.lerp(knee,.18),hip.lerp(knee,.40),hip.lerp(knee,.78),knee],[.018,.025,.021,.014,.010],(.121,.048,.017),.59,leg)
   line('Ant tapered tibia',[knee,knee.lerp(ankle,.23),knee.lerp(ankle,.82),ankle],[.011,.015,.007,.004],(.095,.031,.012),.66,leg+'Lower')
   orb('Ant patellar hinge',knee,(.014,.015,.014),(.152,.068,.023),.55,leg,segments=12,rings=6)
   line('Ant segmented tarsus',[ankle,ankle.lerp(tip,.35),ankle.lerp(tip,.70),tip],[.005,.006,.004,.002],(.063,.022,.009),.75,leg+'Foot',sides=10)
   for j in [-1,1]:line('Paired ant pretarsal claw',[tip+Vector((j*.0025,0,0)),tip+Vector((j*.003,-.009,-.010))],[.0015,.0002],(.11,.046,.014),.42,leg+'Foot',fine,6)
   for j in range(5):
    p=knee.lerp(ankle,.18+j*.14);line('Ant tactile seta',[p,p+Vector((side*.009,0,.003))],[.0007,.0001],(.21,.105,.043),.92,leg+'Lower',fine,3)
 # Sparse tactile setae fit the gaster surface and stay in the detail batch.
 surf=BVHTree.FromPolygons([v.co for v in abdomen.data.vertices],[list(p.vertices) for p in abdomen.data.polygons])
 for i in range(24):
  y=.25+(i%8)*.035;a=(i//8)*math.tau/3+.5;p,n,_,_=surf.find_nearest(Vector((cos(a)*.16,y,.32+sin(a)*.13)))
  line('Ant gastric tactile seta',[p,p+n*.008],[.0007,.0001],(.20,.10,.032),.92,'abdomen',fine,3)

def pose_ant(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION'
 def rotation(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 k=sin(pi*u);death=min(1,u/.75);move=Vector((0,0,0))
 if clip=='walk':move.z=cos(phase*2)*.001
 if clip=='idle':move.z=sin(phase)*.0007
 if clip=='attack':move=Vector((0,-k*.062,-k*.009))
 if clip=='hit':move=Vector((0,k*.025,0))
 if n=='body':
  p.location=p.bone.matrix_local.to_3x3().inverted()@move
  if clip=='death':rotation((0,1,0),death*.10)
 if n=='head':rotation((1,0,0),k*.07 if clip=='attack' else death*.09 if clip=='death' else sin(phase)*.014)
 if n=='abdomen':rotation((1,0,0),sin(phase)*.020 if clip in ['idle','walk'] else death*.08 if clip=='death' else k*.025)
 if n.startswith('mandible'):
  side=-1 if n=='mandibleL' else 1
  rotation((0,0,1),-side*(k*.39 if clip=='attack' else death*.29 if clip=='death' else sin(phase)*.022))
 if n.startswith('antenna'):
  side=-1 if n.startswith('antennaL') else 1
  rotation((0,0,1),side*(-death*.30 if clip=='death' else -k*.20 if clip=='attack' else sin(phase+side*.7+(1 if n.endswith('Tip') else 0))*(.13 if n.endswith('Tip') else .055)))
 for leg,(a,b,c,tip,index,side) in ANT_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  angle=phase+(pi if (index+(side>0))%2 else 0);delta=Vector((0,0,0))
  if clip=='walk':delta=Vector((0,sin(angle)*.039,max(0,-cos(angle))*.045))
  target=c+delta-move
  if clip=='death':target=c.lerp(a+Vector((side*.13,(index-1)*.016,-.08)),death)
  d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist));along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along));bend=Vector((0,0,1))-direction*direction.z;bend.normalize()
  if clip=='death':bend=Quaternion(direction,side*death*math.pi/2)@bend
  knee=a+direction*along+bend*height;upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee);rest=p.bone.matrix_local.to_quaternion();world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted();p.rotation_quaternion=rest.inverted()@world@rest
