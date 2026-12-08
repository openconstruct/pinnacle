"""Connected bat facial sculpt, closed curved membranes and articulated wing arms."""
import bmesh
from mathutils import Matrix,Quaternion
from mathutils.bvhtree import BVHTree

def build_bat():
 global objects,bones
 coat=(.23,.145,.092)
 fur['batCoat']=True
 skin=mat('creature_anatomical_mammal_detail_bat',(.18,.085,.057),0,.72)
 skin['batMembrane']=True
 def feature(o,color,rough=.75,bone='head',membrane=False):
  # UV.x carries physical roughness; UV.y marks membrane skin after the glTF flip.
  for p in o.data.polygons:
   for li in p.loop_indices:
    o.data.uv_layers.active.data[li].uv=(rough,-2 if membrane else 0)
    o.data.color_attributes['Color'].data[li].color=(*color,1)
  return bind(o,bone)
 def skinmesh(name,v,f,color,rough=.75,bone='head',membrane=False):return feature(mesh(name,v,f,skin,c=color,smooth=True),color,rough,bone,membrane)
 def skinsphere(name,p,s,color,rough=.75,bone='head',segments=16,rings=10):return feature(sphere(name,p,s,skin,c=color,segments=segments,rings=rings),color,rough,bone)
 def skintube(name,p,r,color,rough=.75,bone='head',sides=8):return feature(tube(name,p,r,skin,c=color,sides=sides),color,rough,bone)
 def loft(name,sections,sides=32):
  v=[];f=[]
  for y,z,rx,rz in sections:
   for i in range(sides):
    a=i*math.tau/sides;x=math.copysign(abs(cos(a))**.85,cos(a))*rx;v.append((x,y,z+sin(a)*rz))
  for row in range(len(sections)-1):
   for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(reversed(range(sides))),tuple(range((len(sections)-1)*sides,len(sections)*sides))]);return mesh(name,v,f,fur,c=coat,smooth=True)
 # The head is a cranial vault with cheek planes and a short projecting muzzle.
 parts=[loft('Tapered bat thorax',[(.15,-.01,.03,.04),(.09,0,.065,.085),(0,.014,.105,.105),(-.08,.025,.085,.105),(-.13,.045,.07,.075)]),
  loft('Bat skull cheek and nasal stop',[(-.10,.07,.060,.070),(-.15,.09,.091,.088),(-.19,.09,.098,.078),(-.218,.079,.080,.058),(-.233,.060,.050,.031),(-.275,.054,.035,.026)]),
  sphere('Connected bat sternum',(0,-.03,-.034),(.078,.10,.052),fur,c=coat,segments=24,rings=16)]
 bpy.ops.object.select_all(action='DESELECT')
 for o in parts:o.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();body=bpy.context.object
 re=body.modifiers.new('Connected bat anatomy','REMESH');re.mode='VOXEL';re.voxel_size=.0035;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=body.modifiers.new('Facial planes polish','SMOOTH');sm.factor=.20;sm.iterations=2;bpy.ops.object.modifier_apply(modifier=sm.name)
 de=body.modifiers.new('Bat core triangle budget','DECIMATE');de.ratio=min(1,4500/max(1,sum(len(p.vertices)-2 for p in body.data.polygons)));bpy.ops.object.modifier_apply(modifier=de.name)
 body.data.materials.clear()
 for layer in list(body.data.color_attributes):body.data.color_attributes.remove(layer)
 finish(body,fur,c=coat,smooth=True);bind(body,'body');hg=body.vertex_groups.new(name='head')
 for v in body.data.vertices:
  w=max(0,min(1,(-v.co.y-.10)/.055));w=w*w*(3-2*w)
  if w:body.vertex_groups['body'].add([v.index],1-w,'REPLACE');hg.add([v.index],w,'REPLACE')
 body.data.update();surface=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(p.vertices) for p in body.data.polygons])
 def project(p,off=0):q,n,_,_=surface.find_nearest(Vector(p));return q+n*off
 joint('head',(0,-.10,.035),(0,-.21,.085));joint('jaw',(0,-.20,.034),(0,-.265,.027),'head')
 skinsphere('Articulated lower bat jaw',(0,-.245,.032),(.044,.041,.015),(.16,.073,.05),.68,'jaw',24,12)
 skinsphere('Oral recess',(0,-.259,.043),(.039,.027,.005),(.012,.006,.005),.67,'jaw',20,8)
 skinsphere('Bat nasal leather',(0,-.283,.060),(.033,.012,.020),(.092,.039,.028),.48)
 for side in [-1,1]:
  skinsphere('Bat nostril',(side*.017,-.294,.064),(.007,.0035,.0045),(.009,.005,.004),.36,segments=12,rings=8)
  skintube('Split upper bat lip',[(side*.044,-.241,.044),(side*.028,-.272,.040),(side*.006,-.287,.045)],[.0035]*3,(.049,.020,.015),.65,sides=10)
  skintube('Small upper canine',[(side*.028,-.265,.037),(side*.027,-.266,.022)],[.0035,.0006],(.58,.50,.35),.56,sides=8)
  # Front-facing eyes fitted to the cheek, with a dark orbit and raised brow.
  eye,normal,_,_=surface.find_nearest(Vector((side*.065,-.222,.109)))
  tangent=normal.cross(Vector((0,0,1))).normalized();up=normal.cross(tangent).normalized()
  orientation=Matrix((tangent,up,normal)).transposed().to_euler()
  cap=skinsphere('Fitted bat corneal cap',eye-normal*.001,(.011,.008,.004),(.049,.028,.014),.24);cap.rotation_euler=orientation
  iris=skinsphere('Inset amber bat iris',eye+normal*.0031,(.0055,.006,.0009),(.23,.11,.031),.24,segments=16,rings=10);iris.rotation_euler=orientation
  pupil=skinsphere('Bat pupil',eye+normal*.0040,(.0025,.004,.0006),(.004,.004,.003),.24,segments=12,rings=8);pupil.rotation_euler=orientation
  def orbit(target):
   hit,_,_,_=surface.ray_cast(Vector(target)+normal*.035,-normal,.07)
   return hit+normal*.001 if hit is not None else project(target,.001)
  lid=[orbit(eye+tangent*cos(i*math.tau/20)*.012+up*sin(i*math.tau/20)*.009) for i in range(21)]
  skintube('Surface fitted bat eyelid',lid,[.0015]*len(lid),(.077,.036,.021),.82,sides=6)
  brow=[orbit(eye+tangent*t+up*(.011+.002*sin((t+.013)/.026*pi))) for t in [-.013,-.007,0,.007,.013]]
  skintube('Fitted orbital bat brow',brow,[.002,.003,.003,.003,.002],(.22,.12,.068),.86,sides=6)
  # Closed pinnae: bowl-shaped concha, rolled rim and an inner tragus.
  root=project((side*.066,-.158,.15));v=[];f=[];rows=8;cols=14
  for back in [False,True]:
   for row in range(rows+1):
    t=row/rows;span=.046*math.sqrt(max(.0008,1-((2*t-.35)/1.65)**2))
    for col in range(cols+1):
     u=col/cols*2-1;v.append((root.x+side*t*.019+u*span,root.y+.026*sin(pi*t)*(1-u*u)+(.004 if back else 0)+.015*t*t,root.z+t*.155))
   offset=(rows+1)*(cols+1) if back else 0
   for row in range(rows):
    for col in range(cols):a=offset+row*(cols+1)+col;q=(a,a+1,a+cols+2,a+cols+1);f.append(tuple(reversed(q)) if back else q)
  layer=(rows+1)*(cols+1);edge=list(range(cols+1))+[r*(cols+1)+cols for r in range(1,rows+1)]+list(reversed(range(rows*(cols+1),rows*(cols+1)+cols)))+[r*(cols+1) for r in range(rows-1,0,-1)]
  for i,a in enumerate(edge):b=edge[(i+1)%len(edge)];f.append((a,b,b+layer,a+layer))
  ear=skinmesh('Cupped bat pinna',v,f,(.23,.108,.071),.81)
  for p in ear.data.polygons:
   if p.index>=rows*cols:continue
   for li in p.loop_indices:
    index=ear.data.loops[li].vertex_index;t=(index//(cols+1))/rows;u=(index%(cols+1))/cols*2-1
    inset=max(0,1-abs(u))**.45*sin(pi*t)**.6
    ear.data.color_attributes['Color'].data[li].color=(.23-.11*inset,.108-.067*inset,.071-.039*inset,1)
  skintube('Pinna rolled margin',[v[i] for i in edge],[.0025]*len(edge),(.29,.145,.086),.83,sides=6)
  skintube('Bat tragus',[root+Vector((-side*.018,-.008,0)),root+Vector((-side*.010,-.008,.043)),root+Vector((side*.003,-.003,.030))],[.007,.005,.002],(.26,.12,.079),.81,sides=8)
  n='wingL' if side<0 else 'wingR';shoulder=(side*.08,-.046,.024);elbow=(side*.235,.036,.021);wrist=(side*.36,-.14,.033)
  joint(n,shoulder,elbow);joint(n+'Lower',elbow,wrist,n);joint(n+'Hand',wrist,(side*.72,.025,.013),n+'Lower')
  skintube('Bat upper wing arm',[shoulder,elbow],[.023,.014],(.18,.091,.056),.77,n,12)
  skintube('Bat wing forearm',[elbow,wrist],[.014,.009],(.16,.078,.053),.73,n+'Lower',12)
  skinsphere('Bat wrist',wrist,(.011,.013,.011),(.18,.083,.053),.68,n+'Hand',16,10)
  skintube('Hooked bat thumb',[wrist,(side*.385,-.194,.055),(side*.375,-.213,.038)],[.006,.004,.0008],(.27,.15,.085),.68,n+'Hand',8)
  tips=[(side*.72,-.115,.010),(side*.76,.105,-.017),(side*.62,.307,-.027),(side*.39,.38,-.033)]
  for j,tip in enumerate(tips):
   mid=Vector(wrist).lerp(Vector(tip),.52);mid.z+=.013
   skintube('Bat articulated finger '+str(j),[wrist,mid,tip],[.008,.0055,.0018],(.22,.112,.074),.73,n+'Hand',10)
  # Radial panels meet finger struts; scalloped outer edges and camber are actual geometry.
  outline=[(side*.105,.005,-.018),wrist,*tips,(side*.065,.135,-.048)];v=[];f=[];panel=0
  for a,b in zip(outline,outline[1:]):
   a=Vector(a);b=Vector(b);stride=9
   for row in range(9):
    t=row/8
    for col in range(stride):
     u=col/8;edge=a.lerp(b,u)
     # Pull the trailing edge inward between the digits, creating curved scallops.
     if panel>=2:edge=edge.lerp(Vector(wrist),sin(pi*u)*.11)
     p=Vector(wrist).lerp(edge,t);p.z-=sin(pi*t)*sin(pi*u)*.024
     v.append(tuple(p))
   start=panel*81
   for row in range(8):
    for col in range(8):a=start+row*stride+col;f.append((a,a+1,a+stride+1,a+stride))
   panel+=1
  # The arm web joins the shoulder/elbow/wrist to the body-side membrane.
  # Without this patch the finger fan leaves a visible hole around the armpit.
  start=len(v);a=Vector(shoulder);b=Vector(wrist);c=Vector(elbow);d=Vector((side*.065,.135,-.048))
  for row in range(5):
   t=row/4
   for col in range(5):
    u=col/4;p=a.lerp(b,u).lerp(d.lerp(c,u),t);p.z-=sin(pi*t)*sin(pi*u)*.006;v.append(tuple(p))
  for row in range(4):
   for col in range(4):q=start+row*5+col;f.append((q,q+1,q+6,q+5))
  membrane=skinmesh('Curved closed bat wing skin',v,f,(.20,.093,.067),.80,n+'Hand',True)
  bm=bmesh.new();bm.from_mesh(membrane.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000001);bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.calc_area()<1e-10],context='FACES');bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(membrane.data);bm.free()
  solid=membrane.modifiers.new('Opaque membrane thickness','SOLIDIFY');solid.thickness=.0025;solid.offset=0;bpy.context.view_layer.objects.active=membrane;membrane.select_set(True);bpy.ops.object.modifier_apply(modifier=solid.name);membrane.select_set(False)
  membrane.vertex_groups.clear();groups={key:membrane.vertex_groups.new(name=key) for key in ['body',n,n+'Lower',n+'Hand']}
  for p in membrane.data.vertices:
   x=abs(p.co.x);hand=max(0,min(1,(x-.29)/.10));upper=max(0,min(1,(x-.11)/.14))*(1-hand);bodyw=max(0,1-upper-hand);lower=upper*.65;upper*=.35
   for key,w in [('body',bodyw),(n,upper),(n+'Lower',lower),(n+'Hand',hand)]:
    if w>0:groups[key].add([p.index],w,'REPLACE')
  joint('hindL' if side<0 else 'hindR',(side*.044,.095,-.031),(side*.071,.172,-.047));leg='hindL' if side<0 else 'hindR'
  skintube('Bat hind leg',[(side*.044,.095,-.031),(side*.071,.172,-.047)],[.014,.006],(.19,.09,.058),.77,leg,10)
  for j in range(3):skintube('Bat talon',[(side*.071+(j-1)*.007,.172,-.047),(side*.071+(j-1)*.009,.191,-.060),(side*.071+(j-1)*.009,.196,-.042)],[.0025,.002,.0005],(.29,.22,.13),.64,leg,6)
 # Hind-leg membrane closes the center span and gives the body a proper trailing silhouette.
 tail=skinmesh('Bat tail membrane',[(-.06,.095,-.038),(.06,.095,-.038),(.07,.175,-.050),(0,.207,-.055),(-.07,.175,-.050)],[(0,1,3),(1,2,3),(0,3,4)],(.18,.080,.055),.83,'body',True)
 solid=tail.modifiers.new('Closed tail membrane','SOLIDIFY');solid.thickness=.0025;solid.offset=0;bpy.context.view_layer.objects.active=tail;tail.select_set(True);bpy.ops.object.modifier_apply(modifier=solid.name);tail.select_set(False)

def pose_bat(p,n,clip,phase,u):
 # Convert world-space anatomical axes into each bone's local frame.
 p.rotation_mode='QUATERNION'
 def rotate(axis,angle):p.rotation_mode='QUATERNION';p.rotation_quaternion=Quaternion(p.bone.matrix_local.to_3x3().inverted()@Vector(axis),angle)
 def move(v):p.location=p.bone.matrix_local.to_3x3().inverted()@Vector(v)
 k=sin(pi*u)
 if n.startswith('wing'):
  side=-1 if n.startswith('wingL') else 1
  lag=.38 if n.endswith('Lower') else .70 if n.endswith('Hand') else 0
  amount=.18 if n.endswith('Lower') else .12 if n.endswith('Hand') else .55
  flap=sin(phase*(2 if clip=='walk' else 1)-lag)
  rotate((0,1,0),-side*flap*amount)
  if clip=='attack':rotate((0,1,0),-side*(sin(phase-lag)*amount+k*.25))
  if clip=='death':rotate((0,0,1),side*min(1,u/.7)*.95)
 if n=='body':
  if clip in ['idle','walk']:move((0,0,sin(phase*2)*.004))
  if clip=='attack':move((0,-k*.065,k*.012))
  if clip=='hit':move((0,k*.04,0));rotate((0,0,1),k*.14)
  if clip=='death':rotate((0,1,0),min(1,u/.7)*.18)
 if n=='head':
  if clip=='idle':rotate((0,0,1),sin(phase)*.04)
  if clip=='attack':rotate((1,0,0),k*.20)
 if n=='jaw' and clip=='attack':rotate((1,0,0),k*.48)
 if n.startswith('hind') and clip!='death':rotate((1,0,0),sin(phase)*.09)
