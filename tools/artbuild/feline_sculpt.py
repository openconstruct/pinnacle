"""Original cat/jaguar/tiger sculpts, loaded by build_creatures.py.

Keep 15 joints, existing dimensions and two material batches. The detail
material's otherwise unused UV.x stores surface roughness for eyes/ear/nose.
"""
import bmesh
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

def feline_loft(name,sections,material,color,skull=False):
 verts=[];faces=[];sides=32
 for j in range(len(sections)-1):
  a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
  for sub in range(4):
   t=sub/4;p=[.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(4)]
   y,z,rx,rz=p;rx=max(.001,rx);rz=max(.001,rz)
   for i in range(sides):
    ang=i*math.tau/sides;cx=cos(ang);cz=sin(ang)
    if skull:
     cx=math.copysign(abs(cx)**.82,cx);cz=math.copysign(abs(cz)**.90,cz)
     if cz<-.70:cz=-.70+(cz+.70)*.45
    verts.append((cx*rx,y,z+cz*rz))
 y,z,rx,rz=sections[-1]
 for i in range(sides):ang=i*math.tau/sides;verts.append((cos(ang)*rx,y,z+sin(ang)*rz))
 rings=len(verts)//sides
 for row in range(rings-1):
  for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))])
 return mesh(name,verts,faces,material,c=color,smooth=True)

def feline_color(p,kind,palette,h,length,rad,heady,headz):
 x,y,z=p;under=max(0,min(1,(h*.67-z)/(rad*1.05)))
 muzzle=math.exp(-((y-heady+rad*.68)/(rad*.40))**4-((z-headz+rad*.31)/(rad*.36))**4)
 chin=math.exp(-((y-heady+rad*.38)/(rad*.62))**4-((z-headz+rad*.65)/(rad*.20))**4)
 cream=max(under*.65,muzzle*.90,chin*.90)
 shade=.96-.13*max(0,min(1,(z-h*.68)/rad))
 if kind=='tiger':
  phase=y/length*54+sin(z/rad*3.7)*1.0+sin(abs(x)/rad*4.2)*.55
  line=max(0,min(1,(sin(phase)-.45)/.40))
  taper=.42+.58*max(0,sin(z/rad*1.9+y/length*7+.4))
  mark=line*taper
 elif kind=='jaguar':
  # Warped, broken rosettes, with smaller solid spots on the head and limbs.
  u=y/rad*3.2+sin(z/rad*4)*.18;v=z/rad*3.0+sin(y/rad*2)*.19
  near=(100,0,0)
  for a in range(math.floor(u)-1,math.floor(u)+2):
   for b in range(math.floor(v)-1,math.floor(v)+2):
    seed=sin(a*127.1+b*311.7)*43758.5453;seed-=math.floor(seed)
    cx=a+.5+.22*sin(a*9+b*31);cy=b+.5+.22*cos(a*13-b*7)
    dx=u-cx;dy=v-cy;dist=math.sqrt((dx*(.88+seed*.35))**2+(dy*(1.08-seed*.2))**2)
    if dist<near[0]:near=(dist,math.atan2(dy,dx),seed)
  d,angle,seed=near
  if y<heady+rad*.35 or z<h*.40:mark=max(0,min(1,(.23-d)*12))
  else:
   ring=max(0,1-abs(d-(.29+seed*.055))/.065)
   broken=.25+.75*max(0,min(1,(sin(angle*3+seed*9)+.55)*1.5));mark=ring*broken
 else:
  phase=y/length*61+sin(z/rad*3)*1.2+abs(x)/rad*2
  mark=max(0,min(1,(sin(phase)-.66)/.27))*.45
  if y<heady+rad*.30:mark*=.55
 shade*=1-mark*(.87 if kind!='cat' else .72)*(1-cream*.7)
 return tuple(max(.008,min(1,c*shade*(1-cream)+(.66,.61,.49)[k]*cream)) for k,c in enumerate(palette))

def build_feline(kind):
 h=.53 if kind=='cat' else .86;length=.72 if kind=='cat' else 1.28;rad=h*.205;base=h*.68
 heady=-length*.44;headz=h*(.87 if kind=='cat' else .84)
 wide=1.0 if kind=='cat' else 1.22 if kind=='jaguar' else 1.15
 palette={'cat':(.265,.24,.20),'jaguar':(.57,.36,.12),'tiger':(.62,.265,.070)}[kind]
 coat=mat('creature_fur_'+kind,palette,0,.92)
 features=mat('creature_anatomical_mammal_detail',(.12,.07,.04),0,.60)
 tagged={};bonespec={};parts=[]
 def bind(o,b='head',rough=.75):
  tagged[o]=b
  if o.data.materials[0]==features:
   for uv in o.data.uv_layers.active.data:uv.uv=(rough,0)
  return o
 sections=[(length*.44,base*.94,rad*.52,rad*.68),(length*.31,base,rad*wide,rad*1.08),
  (length*.13,base*.97,rad*.82*wide,rad*.76),(-length*.025,base,rad*wide,rad),
  (-length*.21,base*1.035,rad*.98*wide,rad*1.19),(-length*.31,base*1.05,rad*.67,rad*.86)]
 parts.append(feline_loft('Muscular rib cage and tucked abdomen',sections,coat,palette))
 parts.append(tube('Fitted muscular neck',[(0,-length*.27,base),(0,heady+rad*.65,headz-rad*.26),(0,heady+rad*.20,headz)],[rad*.81,rad*.66,rad*.61],coat,c=palette,sides=24))
 skull=[(heady+rad*.83,headz-rad*.06,rad*.42,rad*.53),
  (heady+rad*.48,headz+rad*.07,rad*.70*wide,rad*.78),
  (heady+rad*.02,headz+rad*.02,rad*.84*wide,rad*.70),
  (heady-rad*.36,headz-rad*.14,rad*.78*wide,rad*.51),
  (heady-rad*.64,headz-rad*.25,rad*.53*wide,rad*.34),
  (heady-rad*.89,headz-rad*.28,rad*.35*wide,rad*.23)]
 parts.append(feline_loft('Facial planes and short nasal bridge',skull,coat,palette,True))
 # Paired whisker pads and a definite chin are essential to a feline muzzle.
 for side in [-1,1]:
  parts.append(sphere('Integrated whisker pad',(side*rad*.30*wide,heady-rad*.66,headz-rad*.40),(rad*.34*wide,rad*.37,rad*.26),coat,c=palette,segments=24,rings=16))
  parts.append(sphere('Scapular muscle',(side*rad*.70,-length*.22,base+rad*.13),(rad*.49*wide,length*.105,rad*.90),coat,c=palette,segments=24,rings=16))
 parts.append(sphere('Fitted mandible and chin',(0,heady-rad*.42,headz-rad*.59),(rad*.48*wide,rad*.48,rad*.22),coat,c=palette,segments=24,rings=16))
 paws=[]
 for label,y in [('front',-length*.24),('hind',length*.29)]:
  for side in [-1,1]:
   x=side*rad*.77;n=label+('L' if side<0 else 'R')
   hip=Vector((x,y,base));knee=Vector((x,y+(length*.08 if label=='front' else -length*.14),h*.36))
   ankle=Vector((x,y+(length*.02 if label=='front' else length*.085),h*.12));foot=Vector((x,y-length*.045,h*.045))
   bonespec[n]=(hip,knee,'body');bonespec[n+'Lower']=(knee,ankle,n);bonespec[n+'Paw']=(ankle,foot,n+'Lower')
   parts.append(tube('Connected upper limb',[hip,hip.lerp(knee,.45),knee],[rad*(.60 if label=='hind' else .44)*wide,rad*.38*wide,rad*.23],coat,c=palette,sides=20))
   parts.append(tube('Forearm wrist and hock',[knee,knee.lerp(ankle,.54),ankle,foot],[rad*.23,rad*.18,rad*.13,rad*.20],coat,c=palette,sides=16))
   parts.append(sphere('Broad padded paw',(x,foot.y-rad*.12,h*.040),(rad*.37*wide,rad*.43,h*.035),coat,c=palette,segments=20,rings=12))
   for j in range(4):
    toe=Vector((x+(j-1.5)*rad*.145,foot.y-rad*.34,h*.029))
    parts.append(sphere('Rounded articulated toe',toe,(rad*.105,rad*.20,h*.025),coat,c=palette,segments=12,rings=8))
   paws.append((n,foot,side))
 bpy.ops.object.select_all(action='DESELECT')
 for p in parts:p.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();body=bpy.context.object
 bm=bmesh.new();bm.from_mesh(body.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(body.data);bm.free()
 re=body.modifiers.new('Connected feline anatomy','REMESH');re.mode='VOXEL';re.voxel_size=rad/32;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=body.modifiers.new('Preserve muscle contours','SMOOTH');sm.factor=.26;sm.iterations=2;bpy.ops.object.modifier_apply(modifier=sm.name)
 rest=[(v.co.copy(),v.normal.copy()) for v in body.data.vertices]
 for vert,(p,normal) in zip(body.data.vertices,rest):
  u=(p.y-heady)/rad;xx=abs(p.x)/rad;zz=(p.z-headz)/rad
  if u>.8 or p.z<base*.85:continue
  orbit=math.exp(-((u+.28)/.26)**2-((xx-.66*wide)/.23)**2-((zz-.19)/.25)**2)
  brow=math.exp(-((u+.14)/.35)**4-((xx-.54*wide)/.27)**4-((zz-.49)/.20)**4)
  p-=normal*orbit*rad*.07;p.z+=brow*rad*.09;vert.co=p
 body.data.update()
 de=body.modifiers.new('Feline skin budget','DECIMATE');de.ratio=min(1,8100/max(1,len(body.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 body.data.materials.clear()
 for a in list(body.data.color_attributes):body.data.color_attributes.remove(a)
 finish(body,coat,c=palette,smooth=True);tagged[body]='body'
 colors={v.index:feline_color(v.co,kind,palette,h,length,rad,heady,headz) for v in body.data.vertices}
 for loop in body.data.loops:body.data.color_attributes['Color'].data[loop.index].color=(*colors[loop.vertex_index],1)
 # Blend shoulders/elbows/wrists into the same connected sculpt.
 segments={'body':(Vector((0,length*.30,base)),Vector((0,-length*.25,base)))}
 segments.update({n:(a,b) for n,(a,b,parent) in bonespec.items()})
 groups={n:body.vertex_groups.new(name=n) for n in ['body','head',*bonespec]}
 def distance(p,a,b):d=b-a;t=max(0,min(1,(p-a).dot(d)/max(1e-8,d.length_squared)));return (p-a-d*t).length
 for v in body.data.vertices:
  p=v.co;neck=max(0,min(1,(-p.y-length*.29)/(length*.11))) if p.z>base*.85 else 0
  if neck>.999:weights=[('head',1)]
  else:
   rank=sorted((distance(p,a,b),n) for n,(a,b) in segments.items())[:3]
   raw=[math.exp(-d/(rad*.18)) for d,n in rank];total=sum(raw)
   weights=[(n,w/total*(1-neck)) for (d,n),w in zip(rank,raw)]+[('head',neck)]
  for n,w in weights:
   if w>1e-8:groups[n].add([v.index],w,'REPLACE')
 surface=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(p.vertices) for p in body.data.polygons])
 def project(target,offset=0):
  p,n,index,d=surface.find_nearest(Vector(target));return p+n*offset
 for side in [-1,1]:
  target=Vector((side*rad*.62*wide,heady-rad*.28,headz+rad*.18))
  p,n,index,d=surface.find_nearest(target)
  normals=[v.normal.copy()*math.exp(-(v.co-p).length_squared/(rad*.09)**2) for v in body.data.vertices if (v.co-p).length<rad*.20]
  n=sum(normals,Vector()).normalized() if normals else n
  tangent=n.cross(Vector((0,0,1))).normalized();up=n.cross(tangent).normalized();orient=Matrix((tangent,up,n)).transposed().to_euler()
  r=rad*(.15 if kind=='cat' else .13)
  def orbit(target):
   hit,_,_,_=surface.ray_cast(Vector(target)+n*r*3,-n,r*6)
   return hit+n*rad*.004 if hit is not None else project(target,rad*.004)
  p=orbit(p)
  eye=bind(sphere('Inset corneal cap',p-n*r*.14,(r*.96,r*.68,r*.40),features,c=(.24,.32,.10) if kind=='cat' else (.38,.19,.038),segments=20,rings=12),rough=.23);eye.rotation_euler=orient
  pupil=bind(sphere('Feline pupil',p+n*r*.263,(r*(.20 if kind=='cat' else .29),r*(.56 if kind=='cat' else .31),r*.018),features,c=(.004,.006,.004),segments=20,rings=10),rough=.23);pupil.rotation_euler=orient
  pts=[orbit(p+tangent*cos(i*math.tau/24)*r+up*sin(i*math.tau/24)*r*.70) for i in range(25)]
  rim=bind(tube('Fitted eyelid',pts,[rad*.013]*len(pts),features,c=(.042,.030,.019),sides=8),rough=.72)
  # A curved cup with a rolled rim, not the previous five-vertex triangle.
  eh=rad*(1.02 if kind=='cat' else .63 if kind=='jaguar' else .69);ew=rad*(.34 if kind=='cat' else .39)
  center=Vector((side*rad*.61*wide,heady+rad*.28,headz+rad*.48));verts=[];faces=[];rows=8;cols=12
  for back in [False,True]:
   for row in range(rows+1):
    t=row/rows;span=ew*(max(.015,1-t)**.67 if kind=='cat' else math.sqrt(max(.003,1-t*t)))
    for col in range(cols+1):
     u=col/cols*2-1;depth=rad*.10*(1-u*u)*sin(pi*t)+rad*.10*t
     verts.append(tuple(center+Vector((u*span,depth+(rad*.045 if back else 0),t*eh))))
   offset=(rows+1)*(cols+1) if back else 0
   for row in range(rows):
    for col in range(cols):q=offset+row*(cols+1)+col;f=(q,q+1,q+cols+2,q+cols+1);faces.append(tuple(reversed(f)) if back else f)
  layer=(rows+1)*(cols+1)
  edges=list(range(cols+1))+[row*(cols+1)+cols for row in range(1,rows+1)]+list(reversed(range(rows*(cols+1),rows*(cols+1)+cols)))+[row*(cols+1) for row in range(rows-1,0,-1)]
  for i,a in enumerate(edges):b=edges[(i+1)%len(edges)];faces.append((a,b,b+layer,a+layer))
  ear=bind(mesh('Sculpted cupped ear',verts,faces,coat,c=palette,smooth=True));ear.data.materials.append(features)
  for poly in ear.data.polygons:
   if poly.index>=rows*cols:continue
   row=poly.index//cols;col=poly.index%cols
   if 1<=row<rows-1 and 1<=col<cols-1:
    poly.material_index=1
    for li in poly.loop_indices:
     ear.data.color_attributes['Color'].data[li].color=(.19,.105,.077,1);ear.data.uv_layers.active.data[li].uv=(.84,0)
  # Lip forms follow the two whisker pads; a short philtrum meets a triangular nose.
  mouth=[(side*rad*.57*wide,heady-rad*.50,headz-rad*.54),(side*rad*.45*wide,heady-rad*.82,headz-rad*.52),(side*rad*.19,heady-rad*.98,headz-rad*.48),(0,heady-rad*.99,headz-rad*.42)]
  bind(tube('Defined upper lip',[project(v,rad*.004) for v in mouth],[rad*.008]*len(mouth),features,c=(.026,.016,.012),sides=8),rough=.57)
  for j in range(3):
   start=project((side*rad*.43*wide,heady-rad*(.65+j*.12),headz-rad*(.33+j*.08)),rad*.004)
   end=start+Vector((side*rad*(.72+j*.10),-rad*(.18-j*.10),rad*(.12-j*.13)))
   bind(tube('Curved pale whisker',[start,start.lerp(end,.5)+Vector((0,-rad*.035,rad*.035)),end],[rad*.0028,rad*.0016,rad*.0005],features,c=(.48,.43,.32),sides=4),rough=.92)
  if kind=='tiger':
   for i in range(6):
    start=project((side*rad*.80*wide,heady+rad*(.10+i*.055),headz-rad*(.10+i*.06)))
    tip=start+Vector((side*rad*(.13+i*.012),rad*.17,-rad*.12))
    bind(mesh('Closed cheek ruff lock',[start+Vector((0,-rad*.06,rad*.05)),start+Vector((0,rad*.05,-rad*.035)),tip,start+Vector((-side*rad*.025,0,0))],[(0,1,2),(0,3,1),(0,2,3),(1,3,2)],coat,c=palette,smooth=True))
 # A small fleshy triangular nose, with two nostrils rather than one large black oval.
 np=project((0,heady-rad*1.06,headz-rad*.25),rad*.006)
 nose=bind(mesh('Triangular nasal leather',[(np.x-rad*.235,np.y,np.z+rad*.080),(np.x+rad*.235,np.y,np.z+rad*.080),(np.x,np.y-rad*.035,np.z-rad*.10),(np.x,np.y+rad*.065,np.z)],[(0,1,2),(0,3,1),(0,2,3),(1,3,2)],features,c=(.21,.085,.065) if kind=='cat' else (.20,.105,.078),bevel=rad*.025,smooth=True),rough=.46)
 for side in [-1,1]:bind(sphere('Nostril',(np.x+side*rad*.14,np.y-rad*.009,np.z+rad*.033),(rad*.049,rad*.014,rad*.022),features,c=(.012,.008,.006),segments=12,rings=8),rough=.65)
 bind(tube('Philtrum',[np+Vector((0,-rad*.01,-rad*.10)),project((0,heady-rad*.96,headz-rad*.48),rad*.004)],[rad*.008,rad*.006],features,c=(.026,.015,.01),sides=8),rough=.57)
 for n,foot,side in paws:
  for j in range(4):
   tip=Vector((foot.x+(j-1.5)*rad*.145,foot.y-rad*.50,h*.029))
   bind(tube('Retracted claw tip',[tip,tip+Vector((0,-rad*.060,-h*.004))],[rad*.021,rad*.003],features,c=(.30,.265,.19),sides=8),n+'Paw',rough=.49)
 tailpoints=[(0,length*.40,base),(.045,length*.63,base*.72),(.09,length*.89,base*.36),(.13,length*1.12,h*.10),(.14,length*1.26,h*.12)]
 radii=[rad*.23,rad*.20,rad*.15,rad*.11,rad*.035];smooth_points=[];smooth_radii=[]
 for i in range(len(tailpoints)-1):
  a=Vector(tailpoints[max(0,i-1)]);b=Vector(tailpoints[i]);c=Vector(tailpoints[i+1]);d=Vector(tailpoints[min(len(tailpoints)-1,i+2)])
  for j in range(4):
   t=j/4;smooth_points.append(.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t));smooth_radii.append(radii[i]*(1-t)+radii[i+1]*t)
 smooth_points.append(Vector(tailpoints[-1]));smooth_radii.append(radii[-1])
 tail=bind(tube('Full tapering tail',smooth_points,smooth_radii,coat,c=palette,sides=18),'tail')
 for loop in tail.data.loops:tail.data.color_attributes['Color'].data[loop.index].color=(*feline_color(tail.data.vertices[loop.vertex_index].co,kind,palette,h,length,rad,heady,headz),1)
 # Narrow the face and its fitted features together, fading into the neck.
 # Retain whisker tips so export sizing does not inflate the torso to compensate.
 head_group=body.vertex_groups['head'].index
 for obj,b in tagged.items():
  if obj!=body and b!='head':continue
  matrix=obj.matrix_world.copy();inverse=matrix.inverted()
  points=[matrix@v.co for v in obj.data.vertices]
  whisker=obj.name.startswith('Curved pale whisker')
  if whisker:inner=min(abs(p.x) for p in points);outer=max(abs(p.x) for p in points)
  for v,p in zip(obj.data.vertices,points):
   influence=next((g.weight for g in v.groups if g.group==head_group),0) if obj==body else 1
   if whisker:influence=max(0,min(1,(outer-abs(p.x))/max(1e-8,outer-inner)))
   p.x*=1-.10*influence;v.co=inverse@p
  obj.data.update()
 # The fused skin already has blended weights; attachments follow one socket.
 for obj,b in tagged.items():
  if obj==body:continue
  obj.vertex_groups.new(name=b).add(list(range(len(obj.data.vertices))),1,'REPLACE')
 bpy.ops.object.select_all(action='DESELECT')
 for obj in tagged:obj.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join();body=bpy.context.object;body.name='mesh_foe_'+kind
 bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ad=bpy.data.armatures.new(kind+' feline skeleton');arm=bpy.data.objects.new(kind+' rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 root=ad.edit_bones.new('body');root.head=(0,0,base);root.tail=(0,0,base+h*.18)
 head=ad.edit_bones.new('head');head.head=(0,-length*.28,base+rad*.4);head.tail=(0,heady,headz);head.parent=root
 tailbone=ad.edit_bones.new('tail');tailbone.head=tailpoints[0];tailbone.tail=tailpoints[1];tailbone.parent=root
 for n,(a,b,parent) in bonespec.items():bone=ad.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=ad.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');mod=body.modifiers.new('Feline articulated skin','ARMATURE');mod.object=arm;body.parent=arm;bpy.context.scene.render.fps=24;arm.animation_data_create()
 for clip in ['idle','walk','attack','hit','death']:
  action=bpy.data.actions.new(clip);arm.animation_data.action=action;count=24 if clip in ['idle','walk'] else 16
  for f in range(count+1):
   phase=f/count*math.tau;t=f/count
   for n,p in arm.pose.bones.items():
    p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.location=(0,0,0)
    def move(y=0,z=0):p.location=p.bone.matrix_local.to_3x3().inverted()@Vector((0,y,z))
    if clip=='walk':
     if n in bonespec:
      leg=n.replace('Lower','').replace('Paw','');stride=phase+(pi if leg in ['frontR','hindL'] else 0)
      p.rotation_euler.x=sin(stride)*.25 if n==leg else max(0,-sin(stride))*.35 if n.endswith('Lower') else -sin(stride)*.14
     if n=='body':move(z=(1-cos(phase*2))*h*.003);p.rotation_euler.y=sin(phase)*.012
     if n=='head':p.rotation_euler.x=sin(phase)*.022
     if n=='tail':p.rotation_euler.y=sin(phase)*.11
    if clip=='idle':
     if n=='body':move(z=(1-cos(phase))*h*.0015)
     if n=='head':p.rotation_euler.y=sin(phase)*.018
     if n=='tail':p.rotation_euler.y=sin(phase)*.048
    if clip=='attack':
     wind=sin(pi*min(1,t/.38)) if t<.38 else 0;strike=sin(pi*max(0,min(1,(t-.24)/.76)))**2
     if n=='head':p.rotation_euler.x=wind*.10-strike*.18
     if n=='body':move(y=wind*length*.015-strike*length*.080);p.rotation_euler.x=-strike*.065
     if n in ['frontL','frontR']:p.rotation_euler.x=wind*.20-strike*.15
    if clip=='hit' and n=='body':p.rotation_euler.y=sin(pi*t)*.14
    if clip=='death' and n=='body':p.rotation_euler.z=min(1,t/.8)*1.48
    if clip=='death' and n.endswith('Lower'):p.rotation_euler.x=t*.25
    p.keyframe_insert(data_path='rotation_euler',frame=f);p.keyframe_insert(data_path='location',frame=f)
   if clip in ['walk','attack','death']:
    bpy.context.scene.frame_set(f);bpy.context.view_layer.update();ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get());ground=min((ev.matrix_world@v.co).z for v in ev.data.vertices)
    p=arm.pose.bones['body'];p.location+=p.bone.matrix_local.to_3x3().inverted()@Vector((0,0,.002-ground));p.keyframe_insert(data_path='location',frame=f)
  arm.animation_data.action=None;track=arm.animation_data.nla_tracks.new();track.name=clip;strip=track.strips.new(clip,0,action);strip.action_frame_end=count;track.mute=True
 for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.location=(0,0,0)
 refs=json.loads((SOURCE/'references/feline-dimensions.json').read_text())[kind]
 extent=[max(v.co[k] for v in body.data.vertices)-min(v.co[k] for v in body.data.vertices) for k in range(3)]
 arm.scale=(refs['width']/extent[0],refs['depth']/extent[1],refs['height']/extent[2]);arm.rotation_euler.z=pi
 coat['felineDims']=[h,length,rad,heady,headz];coat['felineScale']=list(arm.scale)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body
 bpy.ops.export_scene.gltf(filepath=str(OUT/(body.name+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_extras=True)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':body.name,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(ad.bones),'clips':['idle','walk','attack','hit','death']})
