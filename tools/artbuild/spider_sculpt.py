"""Original spider sculpt: prosoma, soft abdomen, eight articulated planted feet."""
import bmesh
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree
SPIDER_LEGS={}

def build_spider():
 global SPIDER_LEGS
 SPIDER_LEGS={}
 shell=mat('creature_chitin_spider',(.16,.088,.044),0,.56);shell['spiderSkin']=True
 fine=mat('creature_anatomical_arthropod_detail_spider',(.08,.035,.019),0,.72);fine['spiderDetail']=True
 def skin(o,color,rough=.55,bone='body',material=shell):
  for p in o.data.polygons:
   for li in p.loop_indices:
    o.data.uv_layers.active.data[li].uv=(rough,0)
    o.data.color_attributes['Color'].data[li].color=(*color,1)
  return bind(o,bone)
 def orb(name,p,s,color,rough=.55,bone='body',material=shell,segments=16,rings=10):return skin(sphere(name,p,s,material,c=color,segments=segments,rings=rings),color,rough,bone,material)
 def line(name,p,r,color,rough=.55,bone='body',material=shell,sides=12):return skin(tube(name,p,r,material,c=color,sides=sides),color,rough,bone,material)
 def loft(name,sections,color,rough,bone):
  v=[];f=[];sides=32
  for j in range(len(sections)-1):
   a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
   for sub in range(3):
    t=sub/3;q=[.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(4)]
    y,z,rx,rz=q
    for i in range(sides):
     angle=i*math.tau/sides;cx=cos(angle);cz=sin(angle)
     if bone=='head':cx=math.copysign(abs(cx)**.78,cx);cz=math.copysign(abs(cz)**.9,cz)
     x=cx*max(.003,rx);zz=z+cz*max(.003,rz)
     if bone=='head' and cz>0:zz-=.008*math.exp(-(x/.020)**2-((y+.15)/.035)**2)
     v.append((x,y,zz))
  y,z,rx,rz=sections[-1]
  for i in range(sides):a=i*math.tau/sides;v.append((cos(a)*rx,y,z+sin(a)*rz))
  rings=len(v)//sides
  for row in range(rings-1):
   for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))]);return skin(mesh(name,v,f,shell,c=color,smooth=True),color,rough,bone)
 joint('head',(0,-.09,.22),(0,-.23,.22));joint('abdomen',(0,.035,.22),(0,.20,.25))
 head=loft('Broad shield shaped spider prosoma',[(-.326,.22,.043,.036),(-.299,.233,.086,.065),(-.25,.245,.116,.073),(-.16,.248,.147,.081),(-.08,.23,.126,.071),(-.015,.22,.087,.053),(.028,.22,.037,.028)],(.145,.078,.038),.47,'head')
 # Eye mound merges into the carapace rather than carrying loose black beads.
 mound=sphere('Spider ocular tubercle',(0,-.264,.299),(.076,.042,.025),shell,c=(.14,.068,.030),segments=24,rings=14)
 bpy.ops.object.select_all(action='DESELECT');head.select_set(True);mound.select_set(True);bpy.context.view_layer.objects.active=head;bpy.ops.object.join()
 bm=bmesh.new();bm.from_mesh(head.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(head.data);bm.free()
 re=head.modifiers.new('Connected ocular shield','REMESH');re.mode='VOXEL';re.voxel_size=.003;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=head.modifiers.new('Carapace contour polish','SMOOTH');sm.factor=.20;sm.iterations=2;bpy.ops.object.modifier_apply(modifier=sm.name)
 de=head.modifiers.new('Prosoma surface budget','DECIMATE');de.ratio=min(1,2300/max(1,sum(len(p.vertices)-2 for p in head.data.polygons)));bpy.ops.object.modifier_apply(modifier=de.name)
 head.data.materials.clear()
 for layer in list(head.data.color_attributes):head.data.color_attributes.remove(layer)
 head.vertex_groups.clear();objects.remove(head);finish(head,shell,c=(.145,.078,.038),smooth=True);skin(head,(.145,.078,.038),.47,'head')
 # A pale median stripe and dark radial markings follow the dorsal shield.
 for poly in head.data.polygons:
  for li in poly.loop_indices:
   q=head.data.vertices[head.data.loops[li].vertex_index].co
   dorsal=max(0,min(1,(q.z-.235)/.06));median=math.exp(-(q.x/.026)**4)*dorsal
   ray=max(0,cos(math.atan2(abs(q.x),-(q.y+.13))*13))**10*dorsal
   base=(.145,.078,.038);stripe=(.235,.149,.069)
   head.data.color_attributes['Color'].data[li].color=(*[base[k]*(1-ray*.30)*(1-median*.48)+stripe[k]*median*.48 for k in range(3)],1)
 head.data.update();surface=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
 abdomen=loft('Pear shaped soft spider abdomen',[(.025,.222,.029,.028),(.075,.241,.082,.077),(.14,.261,.152,.123),(.23,.264,.184,.152),(.32,.25,.163,.135),(.41,.233,.105,.086),(.464,.219,.026,.026)],(.115,.067,.033),.79,'abdomen')
 # Pale chevrons follow the curved soft abdomen; the underside remains darker.
 for p in abdomen.data.polygons:
  for li in p.loop_indices:
   co=abdomen.data.vertices[abdomen.data.loops[li].vertex_index].co
   dorsal=max(0,min(1,(co.z-.24)/.10));chevron=max(0,sin(co.y*57+abs(co.x)*31))**8*dorsal
   shade=.92+.06*sin(co.x*140+co.y*96)+chevron*.45
   abdomen.data.color_attributes['Color'].data[li].color=(.115*shade,.067*shade,.033*shade,1)
 line('Flexible spider pedicel',[(0,.005,.215),(0,.035,.219),(0,.065,.232)],[.032,.026,.028],(.074,.038,.020),.75,'body')
 for side in [-1,1]:
  # Four pairs of glass eyes occupy the mound: anterior/posterior median and lateral.
  for j,(x,y,z,r) in enumerate([(.032,-.304,.281,.012),(.028,-.267,.319,.010),(.062,-.294,.281,.008),(.063,-.267,.307,.0075)]):
   p,n,_,_=surface.find_nearest(Vector((side*x,y,z)));tangent=n.cross(Vector((0,0,1))).normalized();up=n.cross(tangent).normalized();orientation=Matrix((tangent,up,n)).transposed().to_euler()
   eye=orb('Fitted spider eye '+str(j),p-n*r*.10,(r,r*.86,r*.36),(.012,.008,.005),.20,'head',fine,16,8);eye.rotation_euler=orientation
   def project(q):
    hit,_,_,_=surface.ray_cast(Vector(q)+n*r*3,-n,r*6)
    return hit+n*.001 if hit is not None else Vector(q)
   pts=[project(p+tangent*cos(i*math.tau/16)*r+up*sin(i*math.tau/16)*r*.87) for i in range(17)]
   line('Fitted spider orbital rim',pts,[.0018 if j<2 else .0013]*len(pts),(.087,.041,.019),.63,'head',fine,6)
  # Eight legs fan out in distinct directions, with tapering femur/tibia/tarsus.
  rows=[(-.23,.105,.33,-.40,.54,-.61,.58,-.65),(-.16,.13,.45,-.20,.66,-.26,.70,-.29),(-.085,.13,.46,.10,.64,.20,.68,.23),(-.02,.10,.34,.29,.51,.51,.55,.55)]
  for i,(y,hipx,kx,ky,ax,ay,tx,ty) in enumerate(rows):
   n='leg'+str(i)+('L' if side<0 else 'R');a=Vector((side*hipx,y,.21));b=Vector((side*kx,ky,.34 if i in [0,3] else .375));c=Vector((side*ax,ay,.047));tip=Vector((side*tx,ty,.013))
   joint(n,a,b);joint(n+'Lower',b,c,n);joint(n+'Foot',c,tip,n+'Lower');SPIDER_LEGS[n]=(a,b,c,tip,i,side)
   line('Coxa trochanter and femur',[a,a.lerp(b,.17),a.lerp(b,.36),a.lerp(b,.78),b],[.029,.038,.031,.023,.019],(.151,.080,.036),.56,n)
   tibia=line('Tapered tibia and metatarsus',[b,b.lerp(c,.22),b.lerp(c,.78),c],[.019,.022,.012,.007],(.129,.061,.025),.59,n+'Lower')
   for poly in tibia.data.polygons:
    for li in poly.loop_indices:
     q=tibia.data.vertices[tibia.data.loops[li].vertex_index].co;t=max(0,min(1,(q-b).dot(c-b)/(c-b).length_squared))
     collar=math.exp(-((t-.13)/.06)**4)*.35+math.exp(-((t-.82)/.06)**4)*.22
     tibia.data.color_attributes['Color'].data[li].color=(*[v*(1-collar) for v in (.129,.061,.025)],1)
   line('Flattened articulated tarsus',[c,c.lerp(tip,.6),tip],[.007,.008,.0035],(.106,.048,.021),.64,n+'Foot',sides=10)
   orb('Patellar joint plate',b,(.022,.022,.024),(.20,.112,.046),.48,n,segments=12,rings=8)
   orb('Metatarsal hinge',c,(.0085,.009,.009),(.071,.032,.015),.77,n+'Lower',fine,12,8)
   for k in [-1,1]:line('Paired hooked spider claw',[tip+Vector((k*.003,0,0)),tip+Vector((k*.004,-.010,-.007)),tip+Vector((k*.003,-.015,-.009))],[.0018,.0012,.0003],(.20,.135,.068),.45,n+'Foot',fine,6)
   for j in range(10):
    t=.12+j*.08;p=b.lerp(c,t);direction=Vector((side*.008,.004*(j%3-1),.007))
    line('Short tibial sensory seta',[p,p+direction],[.0008,.0001],(.28,.172,.080),.93,n+'Lower',fine,3)
  fang='fangL' if side<0 else 'fangR';base=Vector((side*.060,-.30,.209));end=Vector((side*.045,-.365,.142));joint(fang,base,end,'head')
  orb('Muscular chelicera',base+Vector((0,-.016,-.015)),(.031,.036,.038),(.17,.075,.026),.51,fang,segments=20,rings=12)
  line('Recurved venom fang',[base+Vector((side*.003,-.039,-.020)),(side*.057,-.374,.150),(side*.037,-.382,.123),(side*.024,-.365,.128)],[.014,.012,.006,.0006],(.068,.027,.010),.34,fang,fine,12)
  palp='palpL' if side<0 else 'palpR';joint(palp,(side*.081,-.262,.217),(side*.123,-.354,.148),'head')
  line('Short segmented pedipalp',[(side*.081,-.262,.217),(side*.123,-.311,.175),(side*.119,-.354,.145)],[.018,.016,.010],(.17,.087,.036),.64,palp)
  orb('Pedipalp tuft',(side*.119,-.354,.145),(.015,.020,.012),(.144,.069,.029),.83,palp,segments=12,rings=8)
 # Sparse short opaque setae break the abdomen silhouette without fur-card sorting.
 for j in range(52):
  y=.11+(j%13)/12*.28;theta=(j//13)*math.tau/4+.35
  p=Vector((cos(theta)*.16,y,.255+sin(theta)*.13));direction=Vector((cos(theta),.12,sin(theta))).normalized()
  # Ray fit against the authored surface, not a ring floating above the abdomen.
  surf=BVHTree.FromPolygons([v.co for v in abdomen.data.vertices],[list(p.vertices) for p in abdomen.data.polygons]) if j==0 else surf
  hit,normal,_,_=surf.find_nearest(p)
  line('Abdominal tactile seta',[hit,hit+normal*.009],[.0008,.0001],(.26,.154,.065),.93,'abdomen',fine,3)

def pose_spider(p,n,clip,phase,u):
 p.rotation_mode='QUATERNION'
 def rotation(axis,angle):p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 k=sin(pi*u);death=min(1,u/.75);move=Vector((0,0,0))
 if clip=='walk':move.z=cos(phase*2)*.0015
 if clip=='idle':move.z=sin(phase)*.001
 if clip=='attack':move=Vector((0,-k*.045,-k*.018))
 if clip=='hit':move=Vector((0,k*.025,0))
 if n=='body':
  p.location=p.bone.matrix_local.to_3x3().inverted()@move
  if clip=='death':rotation((0,1,0),death*.18)
 if n=='abdomen':rotation((1,0,0),sin(phase)*.024 if clip in ['idle','walk'] else k*.035 if clip=='attack' else death*.08 if clip=='death' else 0)
 if n.startswith('fang') and clip=='attack':rotation((0,1,0),(1 if n=='fangR' else -1)*k*.38)
 if n.startswith('palp'):rotation((1,0,0),death*.65 if clip=='death' else -k*.17 if clip=='attack' else sin(phase)*.025)
 for leg,(a,b,c,tip,index,side) in SPIDER_LEGS.items():
  if n not in [leg,leg+'Lower',leg+'Foot']:continue
  offset=pi if (index+(side>0))%2 else 0;angle=phase+offset;delta=Vector((0,0,0))
  if clip=='walk':delta=Vector((0,sin(angle)*.042,max(0,-cos(angle))*.052))
  if clip=='attack' and index==0:delta=Vector((0,-k*.068,k*.066))
  target=c+delta-move
  if clip=='death':target=c.lerp(a+Vector((side*.14,(index-1.5)*.015,-.07)),death)
  d=target-a;dist=max(.0001,d.length);direction=d/dist;l1=(b-a).length;l2=(c-b).length;dist=max(abs(l1-l2)+.0001,min(l1+l2-.0001,dist))
  along=(l1*l1-l2*l2+dist*dist)/(2*dist);height=math.sqrt(max(0,l1*l1-along*along));bend=Vector((0,0,1))-direction*direction.z;bend.normalize()
  if clip=='death':bend=Quaternion(direction,side*death*math.pi/2)@bend
  knee=a+direction*along+bend*height
  upper=(b-a).rotation_difference(knee-a);lower=(c-b).rotation_difference(target-knee)
  rest=p.bone.matrix_local.to_quaternion()
  world=upper if n==leg else upper.inverted()@lower if n==leg+'Lower' else lower.inverted()
  p.rotation_quaternion=rest.inverted()@world@rest
