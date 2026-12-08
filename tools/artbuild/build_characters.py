"""Layered dungeon crew garments and articulated bodies, front +Z in glTF."""
from pathlib import Path
exec((Path(__file__).parent/'build_assets.py').read_text().split('# BARREL:')[0])
from math import sin,cos,pi
cloth=mat('character_cloth',(.15,.17,.19));hide=mat('character_leather',(.14,.09,.055));flesh=mat('character_skin',(.46,.27,.17));fittings=mat('character_metal',(.22,.24,.25),.65,.6);eyes=mat('character_eye',(.07,.045,.028),0,.28)
beard=mat('creature_fur_character_beard',(.075,.045,.027),0,.92)
sclera=mat('character_sclera',(.70,.66,.56),0,.55)
REF_VERTS=[];REF_FACES=[];REF_UVS=[];REF_FACE_UVS=[];group=''
for line in (SOURCE/'references/makehuman-base.obj').read_text().splitlines():
 if line.startswith('v '):REF_VERTS.append(tuple(map(float,line.split()[1:4])))
 elif line.startswith('vt '):REF_UVS.append(tuple(map(float,line.split()[1:3])))
 elif line.startswith('g '):group=line[2:]
 elif line.startswith('f ') and group=='body':
  REF_FACES.append(tuple(int(v.split('/')[0])-1 for v in line.split()[1:]))
  REF_FACE_UVS.append(tuple(int(v.split('/')[1])-1 for v in line.split()[1:]))
REPORT=[]
for race in ['human','elf','dwarf']:
 for garb in ['robes','pants']:
  bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);objects=[];bones={};h={'human':1.68,'elf':1.78,'dwarf':1.29}[race];s=h/1.68;w=.25 if race=='dwarf' else .20 if race=='human' else .175;palette=(.16,.17,.185) if garb=='robes' else (.20,.20,.17)
  def bind(o,b):
   vg=o.vertex_groups.new(name=b);vg.add(list(range(len(o.data.vertices))),1,'REPLACE');objects.append(o);return o
  def joint(n,a,b,parent='body'):bones[n]=(a,b,parent)
  def sleeve(name,a,b,r0,r1,bone):
   # Cloth gathers around elbow/cuff rather than following a smooth cylinder.
   a=Vector(a);b=Vector(b);axis=(b-a).normalized();u=axis.cross(Vector((0,1,0))).normalized();v=axis.cross(u);verts=[];faces=[];rings=8;sides=16
   for i in range(rings):
    t=i/(rings-1);center=a.lerp(b,t);r=r0*(1-t)+r1*t
    for j in range(sides):
     theta=j*2*pi/sides
     folds=(sin(t*pi*7+theta*1.8)*.075+sin(theta*5+t*3)*.045)*sin(pi*t)**.65
     rr=r*(1+folds);verts.append(tuple(center+rr*(cos(theta)*u+sin(theta)*v)))
   for i in range(rings-1):
    for j in range(sides):q=i*sides+j;n=i*sides+(j+1)%sides;faces.append((q,n,n+sides,q+sides))
   faces.extend([tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))])
   o=bind(mesh(name,verts,faces,cloth,c=palette,smooth=True),bone)
   # Share each elbow ring between the same two joints. The cloth can bend
   # through the elbow rather than rotating as two disconnected rigid tubes.
   other=bone.replace('Lower','') if bone.endswith('Lower') else bone+'Lower'
   blend=o.vertex_groups.new(name=other)
   for i in range(rings):
    t=i/(rings-1);edge=max(0,1-t/.32) if bone.endswith('Lower') else max(0,(t-.68)/.32)
    weight=.5*edge*edge*(3-2*edge)
    if weight:
     ids=list(range(i*sides,(i+1)*sides));o.vertex_groups[bone].add(ids,1-weight,'REPLACE');blend.add(ids,weight,'REPLACE')
   return o
  def shoulder_plate(a,side,k,bone):
   # Overlapping dished steel lames wrap the shoulder from front to back.
   verts=[];faces=[];cols=10;rows=3
   for row in range(rows):
    t=row/(rows-1);x=a[0]+side*(-.075+k*.047+t*.082)*s
    for j in range(cols+1):
     theta=-.10*pi+j/cols*1.2*pi
     y=a[1]+cos(theta)*(.114-k*.006)*s
     z=a[2]+(sin(theta)*(.087-k*.012)-k*.035+(1-t)*.010)*s
     verts.append((x,y,z))
   for row in range(rows-1):
    for j in range(cols):
     q=row*(cols+1)+j;face=(q,q+1,q+cols+2,q+cols+1);faces.append(face if side>0 else tuple(reversed(face)))
   plate=mesh('Dished overlapping pauldron',verts,faces,fittings,c=(.24,.27,.29),smooth=True)
   bind(plate,bone)
   rim=verts[-(cols+1):]
   bind(tube('Rolled pauldron rim',rim,[.0025*s]*len(rim),fittings,c=(.31,.32,.30),sides=5),bone)
  def garment(name,levels,material,color,bone='body',fold=.009):
   v=[];f=[];sides=32
   for k,(z,rx,ry) in enumerate(levels):
    for j in range(sides):
     a=j*math.tau/sides;r=1+sin(a*12+k*.15)*fold;v.append((cos(a)*rx*r,sin(a)*ry*r,z))
   for k in range(len(levels)-1):
    for j in range(sides):a=k*sides+j;b=k*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
   f.extend([tuple(reversed(range(sides))),tuple(range((len(levels)-1)*sides,len(levels)*sides))]);return bind(mesh(name,v,f,material,c=color,smooth=True),bone)
  garment('Layered fitted tunic',[(h*.46,w*.75,.12*s),(h*.53,w*.72,.125*s),(h*.63,w,.145*s),(h*.74,w*1.03,.135*s),(h*.79,w*.86,.11*s)],cloth,palette,fold=.028)
  # Back mantle and layered shoulder capelet, open in front with individual garment folds.
  garment('Shoulder mantle',[(h*.715,w*1.20,.155*s),(h*.75,w*1.27,.14*s),(h*.80,w*.74,.11*s)],hide,(.105,.074,.043))
  garment('Collar',[(h*.79,.078*s,.076*s),(h*.825,.071*s,.07*s)],cloth,(.11,.12,.13))
  garment('Waist belt',[(h*.505,w*.795,.132*s),(h*.538,w*.775,.133*s)],hide,(.14,.095,.05))
  bind(box('Belt buckle',(0,-.141*s,h*.522),(.070*s,.018*s,.052*s),fittings,bevel=.004*s),'body')
  for i in range(5):bind(sphere('Belt rivet',((i-2)*.035*s,-.146*s,h*.522),(.004*s,.004*s,.004*s),fittings,segments=8,rings=6),'body')
  if garb=='robes':
   garment('Pleated lower robe',[(h*.13,w*1.20,.18*s),(h*.22,w*1.12,.165*s),(h*.35,w*.96,.143*s),(h*.50,w*.8,.127*s)],cloth,palette,fold=.085)
   # Raised hem binding and overlapping front panel make the garment thickness readable.
   garment('Bound robe hem',[(h*.13,w*1.215,.182*s),(h*.145,w*1.207,.182*s)],hide,(.23,.17,.10),fold=.083)
   for side in [-1,1]:
    bind(tube('Front embroidered seam',[(side*.07*s,-.181*s,h*.14),(side*.056*s,-.165*s,h*.30),(side*.035*s,-.138*s,h*.50)],[.004*s]*3,hide,c=(.31,.245,.15),sides=8),'body')
  # The CC0 MakeHuman base provides authored facial topology, eyelids, lips,
  # nostrils and ears. Preserve those planes instead of voxel-rounding a skull.
  ref_scale=h/16.6589;selected_ids=[j for j,f in enumerate(REF_FACES) if min(REF_VERTS[i][1] for i in f)>5.55];selected=[REF_FACES[j] for j in selected_ids]
  face=mat('character_skin_face_'+race,(1,1,1),0,.76)
  tex=bpy.data.images.load(str(SOURCE.parent/'tex'/('tex_face_middle.png' if race!='elf' else 'tex_face_young.png')),check_existing=True)
  node=face.node_tree.nodes.new('ShaderNodeTexImage');node.image=tex;face.node_tree.links.new(node.outputs['Color'],face.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
  ids=sorted({i for f in selected for i in f});lookup={old:i for i,old in enumerate(ids)}
  headverts=[]
  for i in ids:
   x,y,z=REF_VERTS[i]
   # The head selection includes clavicle tips. Compress that lower strip
   # into the collar envelope while fading back to authored jaw anatomy.
   neck=max(0,min(1,(6.25-y)/.70));neck=neck*neck*(3-2*neck)
   x=x*(1-neck)+math.tanh(x/.62)*.62*neck
   z=z*(1-neck)+(.075+math.tanh((z-.075)/.575)*.575)*neck
   width=1.18 if race=='dwarf' else .95 if race=='elf' else 1
   if race=='elf':
    # Limit pointed-ear shaping to the pinna; a hard X cutoff distorted the
    # temples and produced stepped edges on the sides of the skull.
    ear=math.exp(-((abs(x)-.90)/.13)**2-((y-7.14)/.31)**2-((z-.42)/.25)**2)*max(0,min(1,(abs(x)-.70)/.12))
    x+=(1 if x>0 else -1)*ear*.18;y+=ear*.14
   headverts.append((x*ref_scale*width,-z*ref_scale,(y+8.1676)*ref_scale))
  head=mesh('Authored anatomical head and neck',headverts,[tuple(lookup[i] for i in f) for f in selected],face,c=(1,1,1),smooth=True)
  rect=json.loads((SOURCE/'references/face-uv-rect.json').read_text());u0,v0,u1,v1=rect
  for polygon,source_id in zip(head.data.polygons,selected_ids):
   for li,uv_id in zip(polygon.loop_indices,REF_FACE_UVS[source_id]):
    u,v=REF_UVS[uv_id];head.data.uv_layers.active.data[li].uv=((u-u0)/(u1-u0),(v-v0)/(v1-v0))
    head.data.color_attributes['Color'].data[li].color=((.9,.94,.97,1) if race=='elf' else (.94,.9,.85,1) if race=='dwarf' else (.94,.94,.94,1))
  bind(head,'head');joint('head',(0,0,h*.79),(0,0,h*.91))
  for side in [-1,1]:
   ex=side*.30775*ref_scale*(1.18 if race=='dwarf' else .95 if race=='elf' else 1);ey=-1.24535*ref_scale;ez=(7.28415+8.1676)*ref_scale
   bind(sphere('Eye sclera',(ex,ey,ez),(.0149*s,.0149*s,.0149*s),sclera,c=(.70,.66,.56),segments=10,rings=6),'head')
   bind(sphere('Amber iris',(ex,ey-.0137*s,ez),(.0065*s,.002*s,.0065*s),eyes,c=(.22,.105,.031),segments=10,rings=6),'head')
   bind(sphere('Eye pupil',(ex,ey-.0155*s,ez),(.0035*s,.002*s,.004*s),eyes,c=(.012,.009,.007),segments=10,rings=6),'head')
  if race=='dwarf':
   beardparts=[]
   for i in range(12):
    x=(i-5.5)*.012*s
    outer=abs(i-5.5)/5.5
    beardparts.append(bind(tube('Rounded tapered beard locks',[(x,-(.127-outer*.010)*s,h*(.879+outer*.014)),(x*.90,-(.149-outer*.009)*s,h*(.864+outer*.011)),(x*.65,-(.149-outer*.010)*s,h*(.841+outer*.030)),(x*.35,-(.129-outer*.008)*s,h*(.813+outer*.055+sin(i*2.7)*.002))],[.008*s,.011*s,.008*s,.002*s],beard,c=(.075+.012*outer,.045+.008*outer,.027+.004*outer),sides=7),'head'))
   # Fuse the locks into one sculpted mass: strand detail comes from the fur
   # surface, while the silhouette follows the jaw without a comb-like top.
   bpy.ops.object.select_all(action='DESELECT')
   for o in beardparts:objects.remove(o);o.select_set(True)
   bpy.context.view_layer.objects.active=beardparts[0];bpy.ops.object.join();o=bpy.context.object;o.name='Connected beard mass'
   re=o.modifiers.new('Connected facial hair','REMESH');re.mode='VOXEL';re.voxel_size=.0035*s;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
   sm=o.modifiers.new('Soft beard contours','SMOOTH');sm.factor=.45;sm.iterations=3;bpy.ops.object.modifier_apply(modifier=sm.name)
   de=o.modifiers.new('Facial hair silhouette budget','DECIMATE');de.ratio=min(1,900/max(1,len(o.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
   o.vertex_groups.clear();o.data.materials.clear()
   for attr in list(o.data.color_attributes):o.data.color_attributes.remove(attr)
   finish(o,beard,c=(.075,.045,.027),smooth=True);bind(o,'head')
  if garb=='pants':
   # Curved plate follows the rib cage rather than forming a flat triangle fan.
   rows=[(.59,.75,.151),(.64,.86,.157),(.70,.88,.153),(.755,.85,.147),(.792,.70,.135)];v=[];faces=[];cols=16
   for row,(height,width,depth) in enumerate(rows):
    for j in range(cols+1):
     u=j/cols*2-1;z=h*height-(h*.02*(1-u*u) if row==len(rows)-1 else 0)
     v.append((u*w*width,-(depth+.038*(1-u*u))*s,z))
   for row in range(len(rows)-1):
    for j in range(cols):q=row*(cols+1)+j;faces.append((q,q+1,q+cols+2,q+cols+1))
   bind(mesh('Curved fitted breastplate',v,faces,fittings,c=(.24,.265,.28),smooth=True),'body')
   for row in [0,len(rows)-1]:
    pts=v[row*(cols+1):(row+1)*(cols+1)]
    bind(tube('Rolled plate edge',pts,[.0035*s]*len(pts),fittings,c=(.34,.30,.21),sides=6),'body')
   pts=[(0,-(depth+.041)*s,h*height-(h*.02 if i==len(rows)-1 else 0)) for i,(height,width,depth) in enumerate(rows)]
   bind(tube('Plate center ridge',pts,[.0025*s]*len(pts),fittings,c=(.26,.28,.30),sides=6),'body')
   for side in [-1,1]:
    for z in [.625,.675,.725]:bind(sphere('Armor edge rivet',(side*w*.77,-.162*s,h*z),(.004*s,.003*s,.004*s),fittings,segments=8,rings=6),'body')
  else:
   for side in [-1,1]:
    pts=[(side*w*.52,-.135*s,h*.78),(side*w*.62,-.163*s,h*.72),(side*w*.40,-.166*s,h*.59),(side*.028*s,-.145*s,h*.54)]
    bind(tube('Layered stole piping',pts,[.006*s]*4,hide,c=(.29,.215,.12),sides=6),'body')
  # Upper/lower arms, articulated gauntlets and separated fingers.
  for side in [-1,1]:
   n='armL' if side<0 else 'armR';a=(side*w*.96,0,h*.748);b=(side*(w+.077*s),-.01*s,h*.59);c=(side*(w+.065*s),-.08*s,h*.455);joint(n,a,b);joint(n+'Lower',b,c,n);joint(n+'Hand',c,(c[0],c[1],c[2]-.075*s),n+'Lower')
   sleeve('Gathered upper sleeve',a,b,.087*s,.060*s,n)
   sleeve('Wrinkled elbow and forearm',b,c,.061*s,.040*s,n+'Lower')
   bind(tube('Leather vambrace',[tuple(b[k]*.25+c[k]*.75 for k in range(3)),c],[.05*s,.043*s],hide,c=(.14,.09,.05),sides=20),n+'Lower')
   bind(sphere('Palm',(c[0],c[1]-.012*s,c[2]-.038*s),(.034*s,.024*s,.048*s),flesh,c=(.42,.245,.16),segments=20,rings=12),n+'Hand')
   for j in range(4):
    x=c[0]+(j-1.5)*.015*s
    bind(tube('Articulated finger',[(x,c[1]-.010*s,c[2]-.044*s),(x,c[1]-.026*s,c[2]-.077*s),(x,c[1]-.017*s,c[2]-.096*s)],[.008*s,.007*s,.004*s],flesh,c=(.42,.245,.16),sides=10),n+'Hand')
   bind(tube('Thumb',[(c[0]-side*.035*s,c[1]-.006*s,c[2]-.015*s),(c[0]-side*.040*s,c[1]-.027*s,c[2]-.052*s)],[.011*s,.006*s],flesh,c=(.42,.245,.16),sides=10),n+'Hand')
   leg='legL' if side<0 else 'legR';hip=(side*.092*s,0,h*.47);knee=(side*.095*s,-.016*s,h*.26);ankle=(side*.092*s,0,h*.07);joint(leg,hip,knee);joint(leg+'Lower',knee,ankle,leg);joint(leg+'Foot',ankle,(ankle[0],-.12*s,.025*s),leg+'Lower')
   bind(tube('Tailored thigh',[hip,knee],[.087*s,.066*s],cloth,c=(.12,.13,.12),sides=20),leg);bind(tube('Calf',[knee,ankle],[.062*s,.041*s],cloth,c=(.11,.12,.11),sides=18),leg+'Lower')
   bind(tube('Boot shaft',[(ankle[0],0,h*.18),ankle],[.057*s,.050*s],hide,c=(.105,.07,.035),sides=20),leg+'Lower')
   bind(sphere('Boot toe',(ankle[0],-.061*s,.043*s),(.059*s,.120*s,.045*s),hide,c=(.115,.078,.044),segments=24,rings=14),leg+'Foot');bind(box('Worn boot sole',(ankle[0],-.048*s,.012*s),(.128*s,.24*s,.024*s),hide,bevel=.010*s,c=(.08,.065,.043)),leg+'Foot')
   for k in range(3):bind(box('Boot straps',(ankle[0],-.050*s,h*(.085+k*.035)),(.1*s,.012*s,.014*s),hide,bevel=.003*s,c=(.19,.13,.075)),leg+'Lower')
   if garb=='pants':
    for k in range(3):
     shoulder_plate(a,side,k,n)
    bind(sphere('Knee guard',(knee[0],knee[1]-.047*s,knee[2]),(.064*s,.028*s,.075*s),fittings,c=(.23,.25,.26),segments=20,rings=12),leg+'Lower')
   # Belt satchel hangs with real seams and a flap.
  bind(sphere('Belt satchel',(w*.88,.04*s,h*.46),(.063*s,.086*s,.09*s),hide,c=(.17,.115,.058),segments=20,rings=14),'body')
  bind(box('Satchel flap',(w*.88,-.039*s,h*.482),(.12*s,.017*s,.07*s),hide,bevel=.009*s,c=(.22,.145,.072)),'body')
  for o in objects:
   if not any(m and m.name.startswith('character_cloth') for m in o.data.materials):continue
   for li,l in enumerate(o.data.loops):
    co=o.matrix_world@o.data.vertices[l.vertex_index].co;shade=.82+.12*sin(co.x*41+sin(co.z*23))*sin(co.z*29+co.y*33);shade*=.78 if co.z<h*.17 else 1
    c=o.data.color_attributes['Color'].data[li].color;o.data.color_attributes['Color'].data[li].color=(*[c[k]*shade for k in range(3)],1)
  bpy.ops.object.select_all(action='DESELECT')
  for o in objects:o.select_set(True)
  bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();body=bpy.context.object;name='mesh_char_'+race+'_'+garb;body.name=name;bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
  ad=bpy.data.armatures.new(name+' skeleton');arm=bpy.data.objects.new(name+' rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT');root=ad.edit_bones.new('body');root.head=(0,0,h*.48);root.tail=(0,0,h*.75)
  for n,(a,b,parent) in bones.items():bone=ad.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=ad.edit_bones[parent]
  bpy.ops.object.mode_set(mode='OBJECT');mod=body.modifiers.new('Crew skeleton','ARMATURE');mod.object=arm;body.parent=arm;bpy.context.scene.render.fps=24;arm.animation_data_create()
  for clip in ['idle','walk','attack','hit','death']:
   action=bpy.data.actions.new(clip);arm.animation_data.action=action;count=24 if clip in ['idle','walk'] else 16
   for f in range(0,count+1,1 if clip=='death' else 2):
    phase=f/count*math.tau
    for n,p in arm.pose.bones.items():
     p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.location=(0,0,0)
     def translate_root(dx=0,dy=0,dz=0):
      # Pose translation is in bone-local axes, not Blender world Z.
      p.location=p.bone.matrix_local.to_3x3().inverted()@Vector((dx,dy,dz))
     if clip=='idle':
      if n=='body':translate_root(dz=sin(phase)*.002*s);p.rotation_euler.y=sin(phase)*.012
      if n=='head':p.rotation_euler.y=sin(phase)*.025;p.rotation_euler.x=sin(phase)*.012
      if n in ['armLLower','armRLower']:p.rotation_euler.x=(1-cos(phase))*.025
     if clip=='walk':
      stride=phase+(pi if 'R' in n else 0)
      if n in ['legL','legR']:p.rotation_euler.x=sin(stride)*.31
      if n in ['legLLower','legRLower']:p.rotation_euler.x=max(0,sin(stride))*.46
      if n in ['legLFoot','legRFoot']:p.rotation_euler.x=-max(0,sin(stride))*.13
      if n in ['armL','armR']:p.rotation_euler.x=-sin(stride)*.21
      if n in ['armLLower','armRLower']:p.rotation_euler.x=-.10-sin(stride)*.06
      if n=='body':translate_root(dx=sin(phase)*.010*s,dz=(1-cos(phase*2))*.004*s);p.rotation_euler.y=sin(phase)*.038
      if n=='head':p.rotation_euler.y=-sin(phase)*.025
     if clip=='attack':
      t=f/count;wind=sin(pi*min(1,t/.43)) if t<.43 else 0
      strike=sin(pi*max(0,min(1,(t-.26)/.74)))**2
      if garb=='pants':
       if n=='armR':p.rotation_euler.x=-wind*1.05-strike*.82;p.rotation_euler.z=-wind*.16+strike*.08
       if n=='armRLower':p.rotation_euler.x=-wind*.75-strike*.30
       if n=='armL':p.rotation_euler.x=-strike*.23
       if n=='armLLower':p.rotation_euler.x=-strike*.35
      else:
       if n in ['armL','armR']:p.rotation_euler.x=-strike*.95-wind*.25;p.rotation_euler.z=(1 if n=='armL' else -1)*strike*.16
       if n in ['armLLower','armRLower']:p.rotation_euler.x=-wind*.55-strike*.40
       if n in ['armLHand','armRHand']:p.rotation_euler.z=(1 if n=='armLHand' else -1)*strike*.24
      if n=='body':p.rotation_euler.y=-wind*.065+strike*.09;p.rotation_euler.x=strike*.035;translate_root(dy=wind*.010*s-strike*.025*s)
      if n=='head':p.rotation_euler.x=wind*.035-strike*.06;p.rotation_euler.y=wind*.04-strike*.05
     if clip=='hit':
      recoil=sin(f/count*pi)**2
      if n=='body':p.rotation_euler.x=-recoil*.10;p.rotation_euler.y=recoil*.06
      if n=='head':p.rotation_euler.x=-recoil*.12
      if n in ['armLLower','armRLower']:p.rotation_euler.x=-recoil*.18
     if clip=='death' and n=='body':p.rotation_euler.z=min(1,f/count)*1.42;translate_root(dz=-min(1,f/count)*h*.37)
     p.keyframe_insert(data_path='rotation_euler',frame=f);p.keyframe_insert(data_path='location',frame=f)
    if clip=='death':
     # Bake ground contact from the deformed mesh for every race/garment.
     bpy.context.scene.frame_set(f);bpy.context.view_layer.update()
     evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
     ground=min((evaluated.matrix_world@v.co).z for v in evaluated.data.vertices)
     rootpose=arm.pose.bones['body'];rootpose.location+=rootpose.bone.matrix_local.to_3x3().inverted()@Vector((0,0,.003-ground))
     rootpose.keyframe_insert(data_path='location',frame=f)
   arm.animation_data.action=None;tr=arm.animation_data.nla_tracks.new();tr.name=clip;strip=tr.strips.new(clip,0,action);strip.action_frame_end=count;tr.mute=True
  for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.location=(0,0,0)
  bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body
  bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False)
  bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(race+'-'+garb+'-rig.blend')))
  REPORT.append({'name':name,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(ad.bones),'height':h})
(SOURCE/'character-manifest.json').write_text(json.dumps(REPORT,indent=2));print('CHARACTERS COMPLETE',REPORT)
