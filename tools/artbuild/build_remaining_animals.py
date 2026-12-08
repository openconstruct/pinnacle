"""Replace the nine remaining land/air animal meshes with articulated anatomical models.
Run: blender -b -t 4 --python tools/artbuild/build_remaining_animals.py
Original geometry; no downloaded textures, images or additional dependencies.
"""
from pathlib import Path
exec((Path(__file__).parent/'build_assets.py').read_text().split('# BARREL:')[0])
from mathutils import Quaternion, Matrix
from math import sin,cos,pi
import struct,sys
exec((Path(__file__).parent/'centipede_sculpt.py').read_text())
exec((Path(__file__).parent/'final_animals_sculpt.py').read_text())
NAMES=['centipede','snake','raven','horse','monkey','cobra','crocodile','bee','ape']
REPORT=[]
face_mat=mat('creature_anatomical_face',(.065,.045,.031),0,.84)
def primate_head(rootz,wide,big):
 # Original simian anatomy: low cranium, projecting muzzle, broad nasal pad,
 # heavy brow and lateral ears. Geometry is independent of the human heads.
 k=1 if big else .72;cz=rootz+.35
 def pos(x,y,z):return (x*k,y*k-.065,cz+z*k)
 parts=[sphere('Low simian cranium',pos(0,0,.055),(.16*k,.13*k,.175*k),hide,c=palette,segments=32,rings=24),
        sphere('Broad cheek planes',pos(0,-.075,-.035),(.16*k,.10*k,.115*k),face_mat,c=(.071,.049,.032),segments=28,rings=20),
        sphere('Projecting muzzle',pos(0,-.15,-.051),(.105*k,.11*k,.052*k),face_mat,c=(.071,.049,.032),segments=28,rings=20)]
 bpy.ops.object.select_all(action='DESELECT')
 for o in parts:o.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();head=bpy.context.object
 re=head.modifiers.new('Connected simian facial planes','REMESH');re.mode='VOXEL';re.voxel_size=.006*k;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=head.modifiers.new('Facial polish','SMOOTH');sm.factor=.35;sm.iterations=3;bpy.ops.object.modifier_apply(modifier=sm.name)
 de=head.modifiers.new('Facial topology budget','DECIMATE');de.ratio=min(1,2300/max(1,len(head.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 head.data.materials.clear()
 for attr in list(head.data.color_attributes):head.data.color_attributes.remove(attr)
 finish(head,face_mat,c=(.068,.046,.031) if big else (.12,.065,.027),smooth=True)
 head.data.materials.append(hide)
 for poly in head.data.polygons:
  center=head.matrix_world@poly.center
  if center.y>-.065-.09*k or center.z>cz+.085*k:
   poly.material_index=1
   for li in poly.loop_indices:head.data.color_attributes['Color'].data[li].color=(*palette,1)
 bind(head,'head')
 # A separate lower jaw opens around the hinge, with an opaque mouth interior.
 # Reuse skin/eye/ivory materials; no transparent layers or extra render passes.
 joint('jaw',pos(0,-.075,-.072),pos(0,-.235,-.112),'head')
 bind(sphere('Articulated mandible',pos(0,-.151,-.123),(.099*k,.102*k,.030*k),face_mat,c=(.065,.039,.025),segments=24,rings=12),'jaw')
 bind(sphere('Dark oral cavity',pos(0,-.151,-.093),(.080*k,.085*k,.022*k),eye,c=(.007,.003,.002),segments=20,rings=10),'jaw')
 bind(tube('Lower lip',[pos(-.076,-.222,-.110),pos(0,-.254,-.117),pos(.076,-.222,-.110)],[.008*k]*3,face_mat,c=(.024,.012,.007),sides=10),'jaw')
 for side in [-1,1]:
  bind(tube('Upper canine',[pos(side*.063,-.233,-.083),pos(side*.060,-.236,-.119)],[.009*k,.001*k],ivory,sides=10),'head')
  for i in range(3):
   x=side*(.012+i*.014)
   bind(tube('Lower incisor',[pos(x,-.237,-.111),pos(x,-.239,-.096)],[.005*k,.004*k],ivory,sides=8),'jaw')
 for side in [-1,1]:
  bind(sphere('Outer ear',pos(side*.163,.008,.015),(.032*k,.022*k,.047*k),hide,c=palette,segments=14,rings=8),'head')
  bind(sphere('Recessed ear cup',pos(side*.173,-.011,.015),(.018*k,.009*k,.030*k),face_mat,c=(.043,.027,.017),segments=16,rings=12),'head')
  bind(sphere('Deep eye socket',pos(side*.066,-.122,.042),(.046*k,.019*k,.031*k),face_mat,c=(.024,.015,.009),segments=14,rings=8),'head')
  bind(sphere('Small amber eye',pos(side*.066,-.138,.041),(.017*k,.010*k,.014*k),eye,c=(.16,.075,.019),segments=14,rings=8),'head')
  bind(sphere('Eye pupil',pos(side*.066,-.147,.041),(.007*k,.003*k,.009*k),eye,c=(.005,.004,.003),segments=14,rings=8),'head')
  bind(tube('Heavy orbital ridge',[pos(side*.020,-.134,.066),pos(side*.065,-.142,.077),pos(side*.113,-.113,.058)],[.022*k,.025*k,.014*k],hide,c=palette,sides=14),'head')
  bind(sphere('Nostril',pos(side*.031,-.254,-.032),(.017*k,.006*k,.010*k),eye,c=(.006,.004,.003),segments=14,rings=8),'head')
 bind(sphere('Broad flat nasal pad',pos(0,-.237,-.025),(.054*k,.022*k,.029*k),face_mat,c=(.025,.017,.012),segments=24,rings=14),'head')
 bind(tube('Defined upper lip',[pos(-.079,-.232,-.090),pos(0,-.261,-.102),pos(.079,-.232,-.090)],[.009*k,.012*k,.009*k],face_mat,c=(.025,.014,.008),sides=10),'head')
hide=mat('creature_fur_anatomical_hide',(.25,.22,.18),0,.82)
scale_mat=mat('creature_anatomical_scale',(.19,.23,.15),0,.7)
shell=mat('creature_anatomical_shell',(.15,.11,.07),.08,.46)
feather=mat('creature_anatomical_feather',(.055,.063,.078),0,.72)
eye=mat('creature_anatomical_eye',(.025,.025,.022),0,.23)
ivory=mat('creature_anatomical_ivory',(.57,.53,.40),0,.64)
wingmat=mat('creature_anatomical_wing',(.35,.31,.23),0,.55)

def old_extent(kind):
 reference=SOURCE/'references/legacy-animal-footprints.json'
 if reference.exists():return json.loads(reference.read_text())[kind]
 p=R/'.design-backup/animal-crowd-book-pass/meshes'/('mesh_foe_'+kind+'.glb')
 b=p.read_bytes();j=json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]]);points=[]
 def visit(i,parent):
  n=j['nodes'][i]
  if 'matrix' in n:m=Matrix([n['matrix'][r::4] for r in range(4)])
  else:
   q=n.get('rotation',[0,0,0,1]);m=Matrix.LocRotScale(Vector(n.get('translation',[0,0,0])),Quaternion((q[3],q[0],q[1],q[2])),Vector(n.get('scale',[1,1,1])))
  m=parent@m
  if 'mesh' in n:
   for primitive in j['meshes'][n['mesh']]['primitives']:
    a=j['accessors'][primitive['attributes']['POSITION']]
    for x in [a['min'][0],a['max'][0]]:
     for y in [a['min'][1],a['max'][1]]:
      for z in [a['min'][2],a['max'][2]]:points.append(m@Vector((x,y,z)))
  for c in n.get('children',[]):visit(c,m)
 for i in j['scenes'][j.get('scene',0)]['nodes']:visit(i,Matrix.Identity(4))
 return max(max(v[k] for v in points)-min(v[k] for v in points) for k in [0,2])

def bind(o,b='body'):
 vg=o.vertex_groups.new(name=b);vg.add(list(range(len(o.data.vertices))),1,'REPLACE');objects.append(o);return o
def joint(n,a,b,parent='body'):bones[n]=(Vector(a),Vector(b),parent)
def surface(name,sections,m,c,sides=32):
 v=[];faces=[]
 for x,y,z,rx,rz in sections:
  for i in range(sides):
   a=i*math.tau/sides;v.append((x+cos(a)*rx,y,z+sin(a)*rz))
 for k in range(len(sections)-1):
  for i in range(sides):a=k*sides+i;b=k*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(reversed(range(sides))),tuple(range((len(sections)-1)*sides,len(sections)*sides))])
 return mesh(name,v,faces,m,c=c,smooth=True)
def skin_surface(name,sections):return surface(name,sections,hide,palette)
def leaf(name,base,tip,width,material,color,bone):
 a=Vector(base);b=Vector(tip);axis=(b-a).normalized();cross=axis.cross(Vector((0,0,1)))
 if cross.length<.01:cross=Vector((1,0,0))
 cross.normalize();v=[];faces=[]
 for row in range(9):
  t=row/8;center=a.lerp(b,t);w=sin(pi*t)**.65*width
  for j in range(5):p=center+cross*((j/4*2-1)*w);p.z+=sin(pi*t)*(1-abs(j/4*2-1))*.012;v.append(tuple(p))
 for row in range(8):
  for j in range(4):q=row*5+j;faces.append((q,q+1,q+6,q+5));faces.append((q+5,q+6,q+1,q))
 return bind(mesh(name,v,faces,material,c=color,smooth=True),bone)
def eye_pair(y,z,x,r,bone='head',amber=(.19,.12,.04)):
 for side in [-1,1]:
  bind(sphere('Recessed socket',(side*x,y,z),(r*1.18,r*.8,r*1.1),face_mat,c=(.065,.045,.035),segments=20,rings=12),bone)
  bind(sphere('Corneal globe',(side*x,y-r*.65,z),(r,r*.55,r),eye,c=amber,segments=24,rings=14),bone)
  bind(sphere('Dark pupil',(side*x,y-r*.97,z),(r*.40,r*.12,r*.67),eye,c=(.009,.010,.010),segments=16,rings=10),bone)
def segment_dist(p,a,b):
 d=b-a;t=max(0,min(1,(p-a).dot(d)/max(1e-8,d.length_squared)));return (p-a-d*t).length
def sculpt(parts,target=5400):
 bpy.ops.object.select_all(action='DESELECT')
 for o in parts:o.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();o=bpy.context.object
 extent=max(o.dimensions);re=o.modifiers.new('Connected anatomy','REMESH');re.mode='VOXEL';re.voxel_size=extent/105;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=o.modifiers.new('Sculpt surface polish','SMOOTH');sm.factor=.22;sm.iterations=2;bpy.ops.object.modifier_apply(modifier=sm.name)
 de=o.modifiers.new('Preserve silhouette budget','DECIMATE');de.ratio=min(1,target/max(1,len(o.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 o.data.materials.clear()
 for a in list(o.data.color_attributes):o.data.color_attributes.remove(a)
 finish(o,scale_mat if kind=='crocodile' else hide,c=palette,smooth=True)
 # Distance-blended skinning connects shoulders, neck and joints instead of
 # moving disconnected spheres/cylinders around a rigid torso.
 segments={'body':(Vector((0,.10,rootz)),Vector((0,-.18,rootz)))}
 segments.update({n:(a,b) for n,(a,b,parent) in bones.items() if not n.startswith(('finger','tail','jaw'))})
 groups={n:o.vertex_groups.new(name=n) for n in segments}
 for vert in o.data.vertices:
  p=o.matrix_world@vert.co;rank=sorted((segment_dist(p,a,b),n) for n,(a,b) in segments.items())[:4]
  weights=[math.exp(-d*28) for d,n in rank];total=sum(weights)
  for (d,n),w in zip(rank,weights):groups[n].add([vert.index],w/total,'REPLACE')
 objects.append(o)
 for li,l in enumerate(o.data.loops):
  p=o.data.vertices[l.vertex_index].co;light=max(0,min(1,(rootz-p.z)/max(.1,rootz*.8)));c=o.data.color_attributes['Color'].data[li].color
  o.data.color_attributes['Color'].data[li].color=(*(min(1,c[k]*(1-.12*light)) for k in range(3)),1)
 return o

selected=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else NAMES
if any(k not in NAMES for k in selected):raise ValueError('Unknown remaining animal')
for kind in selected:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);objects=[];bones={};palette=(.28,.20,.13);rootz=.28;fly=kind in ['raven','bee'];snake=kind in ['snake','cobra'];primate=kind in ['ape','monkey']
 if kind=='centipede':
  build_centipede()
 elif kind=='bee':
  build_bee()
 elif kind=='raven':
  build_raven()
 elif snake:
  build_serpent()
 elif kind=='horse' or primate or kind=='crocodile':
  HORSE_LEGS={}
  horse=kind=='horse';croc=kind=='crocodile';rootz=.83 if horse else .65 if kind=='ape' else .42 if primate else .17
  palette=(.31,.19,.095) if horse else (.090,.061,.038) if kind=='ape' else (.16,.085,.034) if primate else (.19,.23,.13)
  parts=[]
  if horse:
   parts.append(skin_surface('Rib cage, abdominal tuck and pelvis',[(0,.73,.81,.11,.17),(0,.60,.82,.23,.27),(0,.30,.82,.20,.19),(0,0,.85,.255,.29),(0,-.30,.88,.24,.30),(0,-.47,.93,.13,.19)]))
   parts.append(tube('Sloping muscular neck',[(0,-.36,.91),(0,-.48,1.10),(0,-.55,1.32)],[.17,.13,.11],hide,c=palette,sides=32))
   refine_horse_head()
  elif primate:
   big=kind=='ape';wide=.29 if big else .16
   parts.append(skin_surface('Primate chest, scapulae and narrow waist',[(0,.18,rootz*.77,wide*.61,.15),(0,.10,rootz,wide*.72,.22),(0,-.01,rootz+.16,wide*1.1,.22),(0,-.10,rootz+.25,wide,.12)]))
   for side in [-1,1]:parts.append(sphere('Deltoid and scapular mass',(side*wide*.82,-.014,rootz+.12),(wide*.60,.15,.19 if big else .12),hide,c=palette,segments=28,rings=18))
   parts.append(sphere('Trapezius and neck',(0,-.095,rootz+.26),(wide*.7,.16,.16),hide,c=palette,segments=28,rings=18))
   joint('head',(0,-.07,rootz+.20),(0,-.20,rootz+.44));primate_head(rootz,wide,big)
  else:
   parts.append(skin_surface('Low muscular crocodilian body',[(0,.58,.17,.06,.045),(0,.43,.18,.20,.095),(0,.17,.19,.24,.10),(0,-.12,.18,.22,.10),(0,-.34,.18,.16,.085)]))
   parts.append(skin_surface('Flat crocodilian skull and tapered snout',[(0,-.24,.19,.12,.07),(0,-.44,.18,.17,.065),(0,-.65,.16,.11,.044),(0,-.83,.15,.095,.032),(0,-.94,.145,.05,.02)]));joint('head',(0,-.27,.18),(0,-.63,.17));eye_pair(-.445,.236,.126,.016)
   for side in [-1,1]:
    bind(tube('Jaw seam',[(side*.15,-.45,.145),(side*.11,-.66,.13),(side*.065,-.91,.125)],[.003]*3,eye,c=(.04,.045,.025),sides=8),'head')
    for i in range(11):bind(tube('Interlocking tooth',[(side*(.13-i*.006),-.48-i*.038,.145),(side*(.13-i*.006),-.48-i*.038,.133)],[.006,.001],ivory,sides=6),'head')
   for row in range(3):
    for i in range(15):
     x=(row-1)*.095;y=-.32+i*.068;z=.29 if i<11 else .26
     bind(mesh('Raised dorsal scute',[(x-.027,y-.019,z-.02),(x+.027,y-.019,z-.02),(x,y+.025,z+.029),(x,y+.035,z-.02)],[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],scale_mat,c=(.14,.17,.083),smooth=False),'body')
  for side in [-1,1]:
   for label,y in [('front',-.30 if horse else -.03 if primate else -.24),('hind',.48 if horse else .08 if primate else .38)]:
    n=label+('L' if side<0 else 'R');x=side*(.19 if horse else wide*.92 if primate else .19)
    hip=(x,y,rootz*.94);knee=(x+side*(.04 if primate else .01),y+(.09 if label=='front' else -.12),rootz*.48);foot=(x+side*(.06 if primate else .04),y-.035,.05)
    if primate and label=='front':hip=(x,-.05,rootz+.17);knee=(x+side*.14,-.12,rootz*.60);foot=(x+side*.19,-.18,.045)
    joint(n,hip,knee);joint(n+'Lower',knee,foot,n)
    radius=.105 if horse else .095 if primate and kind=='ape' else .06 if primate else .075
    parts.append(tube('Tapered limb muscle',[hip,Vector(hip).lerp(Vector(knee),.5),knee,foot],[radius,radius*.88,radius*.55,radius*.35],hide,c=palette,sides=24))
    if horse:
     HORSE_LEGS[n]=(Vector(hip),Vector(knee),Vector(foot));joint(n+'Foot',foot,Vector(foot)+Vector((0,-.08,0)),n+'Lower')
     bind(sphere('Hoof',(foot[0],foot[1]-.025,.045),(.060,.086,.046),hide,c=(.075,.067,.050),segments=24,rings=14),n+'Foot')
     bind(tube('Fetlock tuft',[(foot[0],foot[1],.15),foot],[.044,.053],hide,c=palette,sides=20),n+'Lower')
    else:
     parts.append(sphere('Knuckle or splayed palm',(foot[0],foot[1]-.025,.051),(.08 if primate else .06,.066,.04),hide,c=palette,segments=24,rings=14))
     for j in range(4):
      a=(foot[0]+(j-1.5)*.025,foot[1]-.04,.045);b=(a[0],a[1]-.08+(abs(j-1.5)*.015),.02)
      bind(tube('Separated digits',[a,Vector(a).lerp(Vector(b),.5),b],[.009,.008,.004],scale_mat if croc else hide,c=palette,sides=10),n+'Lower')
  sculpt(parts,5200)
  if kind=='ape':
   # Opaque tapered locks break the polished silhouette without alpha overdraw.
   for side in [-1,1]:
    for i in range(8):
     x=side*(wide*.88+.065);z=rootz+.22-i*.052;y=.005
     bind(tube('Shoulder fur lock',[(x,y,z),(x+side*.016,y+.004,z-.030),(x+side*.009,y+.009,z-.055)],[.017,.012,.0015],hide,c=tuple(v*(.78+i*.025) for v in palette),sides=6),'frontL' if side<0 else 'frontR')
    for i in range(5):
     x=side*(.10+i*.015);z=rootz+.49-i*.041;y=-.012
     bind(tube('Cheek fur lock',[(x,y,z),(x+side*.018,y+.013,z-.025),(x+side*.012,y+.021,z-.044)],[.013,.009,.001],hide,c=palette,sides=6),'head')
  if horse or kind=='monkey' or croc:
   pts=[(0,.60 if horse else .17 if primate else .48,rootz*.85),(.04,.84 if horse else .43 if primate else .76,rootz*.65),(.08,1.01 if horse else .72 if primate else 1.1,rootz*.32),(.13,1.05 if horse else .92 if primate else 1.4,.04)]
   for i in range(3):
    n='tail'+str(i);joint(n,pts[i],pts[i+1],'body' if i==0 else 'tail'+str(i-1));bind(tube('Tapered tail section',pts[i:i+2],[.065 if horse else .025 if primate else .13/(i+1),.045 if horse else .014 if primate else .025/(i+1)],scale_mat if croc else hide,c=(.085,.064,.04) if horse else palette,sides=24),n)
 # Export the joined body with original footprint, stable pivot/front and clips.
 bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();body=bpy.context.object;body.name='mesh_foe_'+kind;body.data.validate();body.data.update()
 bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ad=bpy.data.armatures.new(kind+' anatomical rig');arm=bpy.data.objects.new(kind+' rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 root=ad.edit_bones.new('body');root.head=(0,0,rootz);root.tail=(0,.15,rootz+.06)
 for n,(a,b,parent) in bones.items():bone=ad.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=ad.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');body.parent=arm;mod=body.modifiers.new('Anatomical deformation','ARMATURE');mod.object=arm;bpy.context.scene.render.fps=24;arm.animation_data_create()
 for clip in ['idle','walk','attack','hit','death']:
  action=bpy.data.actions.new(clip);arm.animation_data.action=action;count=24 if clip in ['idle','walk'] else 16
  for frame in range(0,count+1,2):
   phase=frame/count*math.tau
   for n,p in arm.pose.bones.items():
    p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.rotation_quaternion=Quaternion();p.location=(0,0,0)
    if kind=='centipede':pose_centipede(p,n,clip,phase,frame/count)
    elif kind in ['bee','raven','snake','cobra']:pose_final(p,n,clip,phase,frame/count)
    elif kind=='horse':pose_horse(p,n,clip,phase,frame/count)
    else:
     if clip=='idle' and n=='body':p.location.z=sin(phase)*.003
     if n.startswith('wing') and clip in ['idle','walk']:p.rotation_euler.y=sin(phase*(2 if clip=='walk' else 1))*(.43 if kind=='raven' else .7)*(1 if 'L' in n else -1)
     if clip=='walk':
      if n.startswith(('front','hind')):
       stride=phase+(pi if 'R' in n else 0)+(pi if n.startswith('hind') else 0)
       swing=sin(stride);lift=max(0,cos(stride))
       if n.endswith('Lower'):p.rotation_euler.x=-lift*(.46 if kind=='horse' else .32)
       else:p.rotation_euler.x=swing*(.31 if kind=='horse' else .22)
      if n.startswith('leg'):
       index=int(''.join(c for c in n if c.isdigit()) or 0);stride=phase-index*.55+(pi if 'R' in n else 0)
       p.rotation_euler.z=sin(stride)*.18;p.rotation_euler.x=max(0,cos(stride))*.20
      if n=='body' and (primate or kind=='horse'):p.location.z=(1-cos(phase*2))*.006;p.rotation_euler.z=sin(phase)*(.018 if primate else .009)
      if n=='head' and (primate or kind=='horse'):p.rotation_euler.x=sin(phase*2)*.035
      if n.startswith(('spine','tail')):p.rotation_euler.z=sin(phase-int(''.join(c for c in n if c.isdigit()) or 0)*.48)*.08
     if clip=='attack':
      t=frame/count
      # Anticipation, quick contact, then slower recovery. End exactly at rest.
      wind=sin(pi*min(1,t/.38)) if t<.38 else 0
      strike=sin(pi*min(1,max(0,(t-.28)/.72)))**2
      if n=='head':p.rotation_euler.x=wind*.12-strike*(.28 if primate else .20)
      if n=='body':p.location.y=wind*.018-strike*.065
      if primate:
       if n=='jaw':p.rotation_euler.x=wind*.12+strike*.46
       # One planted supporting arm and one reaching striking arm.
       if n=='frontR':p.rotation_euler.x=wind*.30-strike*.95;p.rotation_euler.z=-strike*.14
       if n=='frontRLower':p.rotation_euler.x=-wind*.55+strike*.22
       if n=='frontL':p.rotation_euler.x=-strike*.12
       if n=='body':p.rotation_euler.z=wind*.045-strike*.10
      elif kind=='horse':
       if n in ['frontL','frontR']:p.rotation_euler.x=wind*.35-strike*.62
       if n in ['frontLLower','frontRLower']:p.rotation_euler.x=-wind*.65+strike*.12
      elif snake or kind=='crocodile':
       if n.startswith(('spine','tail')):
        index=int(''.join(c for c in n if c.isdigit()) or 0)
        p.rotation_euler.z=(wind*.10-strike*.13)*cos(index*.6)
      elif fly and n.startswith('wing'):
       p.rotation_euler.y=(wind*.7-strike*.65)*(1 if 'L' in n else -1)
      elif n.startswith('leg'):
       p.rotation_euler.z=strike*.15*(1 if 'L' in n else -1)
     if clip=='idle' and n=='head' and primate:
      p.rotation_euler.z=sin(phase)*.035;p.rotation_euler.x=sin(phase)*.018
     if clip=='hit' and n=='body':p.rotation_euler.x=sin(frame/count*pi)*.12
     if clip=='death' and n=='body':p.rotation_euler.y=frame/count*1.42;p.location.z=-frame/count*max(.04,rootz*.5)
    p.keyframe_insert(data_path='rotation_quaternion' if kind in ['centipede','bee','raven','snake','cobra','horse'] else 'rotation_euler',frame=frame);p.keyframe_insert(data_path='location',frame=frame)
   if kind in ['centipede','snake','cobra','horse'] or (kind in ['bee','raven'] and clip=='death'):
    bpy.context.scene.frame_set(frame);bpy.context.view_layer.update();evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    ground=min((evaluated.matrix_world@v.co).z for v in evaluated.data.vertices);p=arm.pose.bones['body']
    p.location+=p.bone.matrix_local.to_3x3().inverted()@Vector((0,0,.002-ground));p.keyframe_insert(data_path='location',frame=frame)
  arm.animation_data.action=None;track=arm.animation_data.nla_tracks.new();track.name=clip;strip=track.strips.new(clip,0,action);strip.action_frame_end=count;track.mute=True
 for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.rotation_quaternion=Quaternion();p.location=(0,0,0)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body;arm.rotation_euler.z=pi
 if kind in ['centipede','bee','raven','snake','cobra','horse'] and sum(len(p.vertices)-2 for p in body.data.polygons)>=15000:raise RuntimeError(kind+' triangle budget exceeded')
 extent=max(max(v.co[i] for v in body.data.vertices)-min(v.co[i] for v in body.data.vertices) for i in [0,1]);target=old_extent(kind);arm.scale=(target/extent,)*3
 bpy.ops.export_scene.gltf(filepath=str(OUT/('mesh_foe_'+kind+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_extras=True)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':'mesh_foe_'+kind,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(ad.bones),'footprint':target,'clips':['idle','walk','attack','hit','death']});print('ANIMAL COMPLETE',REPORT[-1],flush=True)
manifest=SOURCE/'remaining-animal-manifest.json'
records={r['name']:r for r in json.loads(manifest.read_text())} if manifest.exists() else {}
records.update({r['name']:r for r in REPORT})
manifest.write_text(json.dumps([records['mesh_foe_'+k] for k in NAMES if 'mesh_foe_'+k in records],indent=2));print('REMAINING ANIMALS COMPLETE',REPORT)
