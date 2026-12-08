"""Original rat anatomy, using the shared workshop's mesh/finish helpers."""

def build_rodent():
 h=.22;length=.43;rad=.0451;base=.074;heady=-.199;headz=.114
 coat=mat('creature_fur_rat',(1,1,1),0,.93)
 features=mat('creature_anatomical_mammal_detail_rat',(1,1,1),0,.72)
 palette=(.16,.128,.095);pink=(.29,.155,.12);tagged={};parts=[];bonespec={}
 def bind(o,b='head',rough=.75):
  tagged[o]=b
  if o.data.materials[0]==features:
   for uv in o.data.uv_layers.active.data:uv.uv=(rough,0)
  return o
 # A crouched rib cage, rising to the haunches; short forelimbs and flexed hocks.
 sections=[(length*.43,base*1.10,rad*.48,rad*.54),(length*.29,base*1.30,rad*1.03,rad*1.00),
  (length*.13,base*1.15,rad*.97,rad*.94),(-length*.04,base*.97,rad*.88,rad*.89),
  (-length*.22,base*.98,rad*.77,rad*.81),(-length*.31,base*1.01,rad*.54,rad*.61)]
 parts.append(feline_loft('Arched rat back and compact rib cage',sections,coat,palette))
 parts.append(tube('Tapered rat neck',[(0,-length*.27,base),(0,heady+rad*.48,headz-rad*.11),(0,heady,headz)],[rad*.61,rad*.55,rad*.45],coat,c=palette,sides=24))
 skull=[(heady+rad*.71,headz,rad*.34,rad*.47),(heady+rad*.32,headz+rad*.05,rad*.61,rad*.65),
  (heady-rad*.24,headz-rad*.04,rad*.57,rad*.52),(heady-rad*.81,headz-rad*.19,rad*.39,rad*.35),
  (heady-rad*1.43,headz-rad*.25,rad*.23,rad*.24),(heady-rad*1.94,headz-rad*.27,rad*.115,rad*.15)]
 parts.append(feline_loft('Tapered rodent skull and nasal wedge',skull,coat,palette,True))
 for side in [-1,1]:
  parts.append(sphere('Subtle whisker pad',(side*rad*.16,heady-rad*1.46,headz-rad*.34),(rad*.19,rad*.36,rad*.19),coat,c=palette,segments=20,rings=12))
 feet=[]
 for label,y in [('front',-length*.24),('hind',length*.27)]:
  for side in [-1,1]:
   x=side*rad*.70;n=label+('L' if side<0 else 'R')
   hip=Vector((x,y,base));knee=Vector((side*rad*.88,y+(length*.045 if label=='front' else -length*.11),h*.14))
   ankle=Vector((side*rad*.84,y+(length*.013 if label=='front' else length*.065),h*.055));foot=Vector((side*rad*.84,y-length*.026,h*.029))
   bonespec[n]=(hip,knee,'body');bonespec[n+'Lower']=(knee,ankle,n);bonespec[n+'Paw']=(ankle,foot,n+'Lower')
   parts.append(tube('Joined shoulder and flexed haunch',[hip,hip.lerp(knee,.44),knee],[rad*(.90 if label=='hind' else .35),rad*(.68 if label=='hind' else .29),rad*.20],coat,c=palette,sides=24))
   parts.append(tube('Short forearm and ankle',[knee,knee.lerp(ankle,.55),ankle],[rad*.20,rad*.14,rad*.105],coat,c=palette,sides=16))
   feet.append((n,ankle,foot,label,side))
 bpy.ops.object.select_all(action='DESELECT')
 for p in parts:p.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();body=bpy.context.object
 bm=bmesh.new();bm.from_mesh(body.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(body.data);bm.free()
 re=body.modifiers.new('Connected crouched rodent anatomy','REMESH');re.mode='VOXEL';re.voxel_size=rad/31;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=body.modifiers.new('Keep anatomical planes','SMOOTH');sm.factor=.24;sm.iterations=2;bpy.ops.object.modifier_apply(modifier=sm.name)
 rest=[(v.co.copy(),v.normal.copy()) for v in body.data.vertices]
 for v,(p,normal) in zip(body.data.vertices,rest):
  u=(p.y-heady)/rad;xx=abs(p.x)/rad;zz=(p.z-headz)/rad
  if u>.5 or p.z<base*.82:continue
  socket=math.exp(-((u+.37)/.28)**2-((xx-.51)/.21)**2-((zz-.25)/.24)**2)
  brow=math.exp(-((u+.24)/.36)**4-((xx-.45)/.25)**4-((zz-.50)/.17)**4)
  p-=normal*socket*rad*.045;p.z+=brow*rad*.04;v.co=p
 body.data.update()
 de=body.modifiers.new('Rodent connected skin budget','DECIMATE');de.ratio=min(1,6100/max(1,len(body.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 body.data.materials.clear()
 for a in list(body.data.color_attributes):body.data.color_attributes.remove(a)
 finish(body,coat,c=palette,smooth=True);tagged[body]='body'
 for loop in body.data.loops:
  p=body.data.vertices[loop.vertex_index].co;under=max(0,min(1,(base-rad*.20-p.z)/(rad*.8)));back=max(0,min(1,(p.z-base)/rad))
  color=tuple(c*(.99-back*.26)*(1-under*.6)+(.26,.218,.168)[k]*under*.6 for k,c in enumerate(palette))
  body.data.color_attributes['Color'].data[loop.index].color=(*color,1)
 segments={'body':(Vector((0,length*.30,base)),Vector((0,-length*.25,base)))};segments.update({n:(a,b) for n,(a,b,parent) in bonespec.items()})
 groups={n:body.vertex_groups.new(name=n) for n in ['body','head',*bonespec]}
 def distance(p,a,b):d=b-a;t=max(0,min(1,(p-a).dot(d)/max(1e-8,d.length_squared)));return (p-a-d*t).length
 for v in body.data.vertices:
  p=v.co;neck=max(0,min(1,(-p.y-length*.30)/(length*.10))) if p.z>base*.80 else 0
  if neck>.999:weights=[('head',1)]
  else:
   rank=sorted((distance(p,a,b),n) for n,(a,b) in segments.items())[:3];raw=[math.exp(-d/(rad*.17)) for d,n in rank];total=sum(raw)
   weights=[(n,w/total*(1-neck)) for (d,n),w in zip(rank,raw)]+[('head',neck)]
  for n,w in weights:
   if w>1e-8:groups[n].add([v.index],w,'REPLACE')
 surface=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(p.vertices) for p in body.data.polygons])
 def project(target,offset=0):p,n,idx,d=surface.find_nearest(Vector(target));return p+n*offset
 for side in [-1,1]:
  target=Vector((side*rad*.51,heady-rad*.37,headz+rad*.25));p,n,idx,d=surface.find_nearest(target)
  normals=[v.normal.copy()*math.exp(-(v.co-p).length_squared/(rad*.11)**2) for v in body.data.vertices if (v.co-p).length<rad*.22]
  n=sum(normals,Vector()).normalized() if normals else n
  tangent=n.cross(Vector((0,0,1))).normalized();up=n.cross(tangent).normalized();orient=Matrix((tangent,up,n)).transposed().to_euler();r=rad*.17
  def orbit(target):
   hit,_,_,_=surface.ray_cast(Vector(target)+n*r*3,-n,r*6)
   return hit+n*rad*.003 if hit is not None else project(target,rad*.003)
  p=orbit(p)
  eye=bind(sphere('Inset glossy rat eye',p-n*r*.12,(r*.95,r*.86,r*.40),features,c=(.010,.007,.004),segments=24,rings=14),rough=.23);eye.rotation_euler=orient
  pts=[orbit(p+tangent*cos(i*math.tau/28)*r+up*sin(i*math.tau/28)*r*.88) for i in range(29)]
  bind(tube('Surface fitted rodent eyelid',pts,[rad*.009]*len(pts),features,c=(.028,.019,.014),sides=8),rough=.70)
  # A rounded pinna with a curved bowl, rolled margin and narrow folded root.
  center=Vector((side*rad*.46,heady+rad*.15,headz+rad*.48));verts=[];faces=[];sides=24;rings=7
  for back in [False,True]:
   for row in range(rings+1):
    t=row/rings
    for col in range(sides):
     a=col/sides*math.tau;xx=cos(a)*rad*.39*t;zz=sin(a)*rad*.48*t
     y=rad*.105*(1-t*t)+(rad*.035 if back else 0)
     verts.append(tuple(center+Vector((xx,y,zz))))
   offset=(rings+1)*sides if back else 0
   for row in range(rings):
    for col in range(sides):q=offset+row*sides+col;nextq=offset+row*sides+(col+1)%sides;f=(q,nextq,nextq+sides,q+sides);faces.append(tuple(reversed(f)) if back else f)
  layer=(rings+1)*sides
  for col in range(sides):a=rings*sides+col;b=rings*sides+(col+1)%sides;faces.append((a,b,b+layer,a+layer))
  ear=bind(mesh('Cupped rounded rat pinna',verts,faces,features,c=pink,smooth=True),rough=.82)
  for poly in ear.data.polygons:
   row=poly.index//sides
   for li in poly.loop_indices:
    edge=1 if row>=rings-1 else 0;ear.data.color_attributes['Color'].data[li].color=(*tuple(c*(.80 if edge else 1) for c in pink),1)
  # Two tiny nasal openings and a split upper lip follow the tapered muzzle.
  mouth=[(side*rad*.26,heady-rad*1.29,headz-rad*.49),(side*rad*.17,heady-rad*1.75,headz-rad*.43),(0,heady-rad*1.98,headz-rad*.32)]
  bind(tube('Rodent lip seam',[project(v,rad*.003) for v in mouth],[rad*.006]*3,features,c=(.039,.021,.017),sides=8),rough=.61)
  for j in range(5):
   start=project((side*rad*.23,heady-rad*(1.38+j*.095),headz-rad*(.25+j*.025)),rad*.003)
   end=start+Vector((side*rad*(.85+j*.16),rad*(.22-j*.12),rad*(.26-j*.15)))
   bind(tube('Tapered rodent whisker',[start,start.lerp(end,.5)+Vector((0,-rad*.10,rad*.04)),end],[rad*.0017,rad*.0010,rad*.0003],features,c=(.33,.29,.23),sides=4),rough=.92)
 np=project((0,heady-rad*2.03,headz-rad*.23),rad*.008)
 bind(sphere('Soft rodent nasal leather',np,(rad*.135,rad*.080,rad*.092),features,c=(.27,.13,.105),segments=20,rings=12),rough=.46)
 for side in [-1,1]:bind(sphere('Small nostril',np+Vector((side*rad*.078,-rad*.065,rad*.02)),(rad*.020,rad*.010,rad*.016),features,c=(.020,.010,.008),segments=10,rings=8),rough=.55)
 # Four forefingers and five longer hind toes, skin rather than furry dog paws.
 for n,ankle,foot,label,side in feet:
  bind(tube('Bare rat wrist and palm',[ankle,foot+Vector((0,rad*.06,0)),foot],[rad*.105,rad*.17,rad*.19],features,c=pink,sides=16),n+'Paw',rough=.79)
  count=4 if label=='front' else 5
  for j in range(count):
   spread=(j-(count-1)/2)*rad*.12;root=foot+Vector((spread,0,0));reach=rad*(.38 if label=='front' else .61)*(1-.10*abs(j-(count-1)/2))
   tip=root+Vector((spread*.32,-reach,-h*.006));mid=root.lerp(tip,.54)+Vector((0,0,h*.003))
   bind(tube('Articulated bare digit',[root,mid,tip],[rad*.041,rad*.033,rad*.020],features,c=pink,sides=10),n+'Paw',rough=.81)
   bind(tube('Small curved nail',[tip,tip+Vector((0,-rad*.07,-h*.002))],[rad*.018,rad*.002],features,c=(.35,.31,.25),sides=8),n+'Paw',rough=.49)
 # Long smooth naked tail, with annular skin detail carried in existing UV.y.
 tailpoints=[Vector(p) for p in [(0,length*.40,base),(.036,length*.63,base*.70),(.073,length*.88,h*.18),(.119,length*1.11,h*.041),(.14,length*1.26,h*.053)]]
 radii=[rad*.16,rad*.12,rad*.079,rad*.045,rad*.008];smooth_points=[];smooth_radii=[]
 for i in range(4):
  a=tailpoints[max(0,i-1)];b=tailpoints[i];c=tailpoints[i+1];d=tailpoints[min(4,i+2)]
  for j in range(8):
   t=j/8;smooth_points.append(.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t));smooth_radii.append(radii[i]*(1-t)+radii[i+1]*t)
 smooth_points.append(tailpoints[-1]);smooth_radii.append(radii[-1])
 tail=bind(tube('Smooth annulated rodent tail',smooth_points,smooth_radii,features,c=(.24,.14,.108),sides=20),'tail',rough=.81)
 for loop in tail.data.loops:tail.data.uv_layers.active.data[loop.index].uv.y=2+(loop.vertex_index//20)/(len(smooth_points)-1)
 for obj,b in tagged.items():
  if obj!=body:obj.vertex_groups.new(name=b).add(list(range(len(obj.data.vertices))),1,'REPLACE')
 bpy.ops.object.select_all(action='DESELECT')
 for obj in tagged:obj.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join();body=bpy.context.object;body.name='mesh_foe_rat'
 body.data.validate();body.data.update();bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ad=bpy.data.armatures.new('rat crouched skeleton');arm=bpy.data.objects.new('rat rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 root=ad.edit_bones.new('body');root.head=(0,length*.1,base);root.tail=(0,length*.1,base+h*.18)
 head=ad.edit_bones.new('head');head.head=(0,-length*.29,base);head.tail=(0,heady,headz);head.parent=root
 tailbone=ad.edit_bones.new('tail');tailbone.head=tailpoints[0];tailbone.tail=tailpoints[1];tailbone.parent=root
 for n,(a,b,parent) in bonespec.items():bone=ad.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=ad.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');mod=body.modifiers.new('Rodent articulated skin','ARMATURE');mod.object=arm;body.parent=arm;bpy.context.scene.render.fps=24;arm.animation_data_create()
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
      p.rotation_euler.x=sin(stride)*.20 if n==leg else max(0,-sin(stride))*.28 if n.endswith('Lower') else -sin(stride)*.12
     if n=='body':move(z=(1-cos(phase*2))*h*.003);p.rotation_euler.y=sin(phase)*.022
     if n=='head':p.rotation_euler.x=sin(phase)*.02
     if n=='tail':p.rotation_euler.y=sin(phase)*.08
    if clip=='idle':
     if n=='body':move(z=(1-cos(phase))*h*.002)
     if n=='head':p.rotation_euler.y=sin(phase)*.018;p.rotation_euler.x=sin(phase*2)*.010
     if n=='tail':p.rotation_euler.y=sin(phase)*.024
    if clip=='attack':
     wind=sin(pi*min(1,t/.35)) if t<.35 else 0;strike=sin(pi*max(0,min(1,(t-.20)/.80)))**2
     if n=='head':p.rotation_euler.x=wind*.08-strike*.13
     if n=='body':move(y=wind*length*.012-strike*length*.085);p.rotation_euler.x=-strike*.04
     if n in ['frontL','frontR']:p.rotation_euler.x=wind*.12-strike*.12
    if clip=='hit' and n=='body':p.rotation_euler.y=sin(pi*t)*.16
    if clip=='death' and n=='body':p.rotation_euler.z=min(1,t/.8)*1.48
    if clip=='death' and n.endswith('Lower'):p.rotation_euler.x=t*.28
    p.keyframe_insert(data_path='rotation_euler',frame=f);p.keyframe_insert(data_path='location',frame=f)
   if clip in ['walk','attack','death']:
    bpy.context.scene.frame_set(f);bpy.context.view_layer.update();ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get());ground=min((ev.matrix_world@v.co).z for v in ev.data.vertices)
    p=arm.pose.bones['body'];p.location+=p.bone.matrix_local.to_3x3().inverted()@Vector((0,0,.002-ground));p.keyframe_insert(data_path='location',frame=f)
  arm.animation_data.action=None;track=arm.animation_data.nla_tracks.new();track.name=clip;strip=track.strips.new(clip,0,action);strip.action_frame_end=count;track.mute=True
 for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.location=(0,0,0)
 refs=json.loads((SOURCE/'references/rodent-dimensions.json').read_text());extent=[max(v.co[k] for v in body.data.vertices)-min(v.co[k] for v in body.data.vertices) for k in range(3)]
 arm.scale=(refs['width']/extent[0],refs['depth']/extent[1],refs['height']/extent[2]);arm.rotation_euler.z=pi
 coat['rodentCoat']=True;features['rodentSkin']=True
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body
 bpy.ops.export_scene.gltf(filepath=str(OUT/'mesh_foe_rat.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_extras=True)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'rat-rig.blend'))
 REPORT.append({'name':body.name,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(ad.bones),'clips':['idle','walk','attack','hit','death']})
