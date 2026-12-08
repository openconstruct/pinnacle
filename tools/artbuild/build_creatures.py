"""Anatomical quadruped workshop: connected sculpt, articulated hocks and paws.
Blender 4.5: blender -b -t 4 --python tools/artbuild/build_creatures.py
"""
from pathlib import Path
exec((Path(__file__).parent/'build_assets.py').read_text().split('# BARREL:')[0])
from math import sin,cos,pi
from mathutils import noise
import sys
exec((Path(__file__).parent/'feline_sculpt.py').read_text())
exec((Path(__file__).parent/'rodent_sculpt.py').read_text())
OUT=R/'art/mesh';REPORT=[]
def loft(name,sections,material,color,sides=24):
 verts=[];faces=[]
 for y,z,rx,rz in sections:
  for i in range(sides):
   a=i*math.tau/sides;verts.append((cos(a)*rx,y,z+sin(a)*rz))
 for k in range(len(sections)-1):
  for i in range(sides):a=k*sides+i;b=k*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces+=[tuple(reversed(range(sides))),tuple(range((len(sections)-1)*sides,len(sections)*sides))]
 return mesh(name,verts,faces,material,c=color,smooth=True)
ALL_KINDS=['rat','fox','jackal','wolf','dog','cat','jaguar','tiger']
selected=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ALL_KINDS
if any(k not in ALL_KINDS for k in selected):raise ValueError('Unknown mammal species')
for kind in selected:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 if kind in ['cat','jaguar','tiger']:
  build_feline(kind);continue
 if kind=='rat':
  build_rodent();continue
 rodent=kind=='rat';feline=kind in ['cat','jaguar','tiger'];big=kind in ['jaguar','tiger']
 h=.22 if rodent else .53 if kind=='cat' else .86 if big else .76 if kind in ['wolf','dog'] else .64
 length=.43 if rodent else .72 if kind=='cat' else 1.28 if big else 1.08 if kind=='wolf' else .94
 palette={'rat':(.28,.235,.19),'fox':(.57,.25,.085),'jackal':(.34,.28,.18),'wolf':(.26,.285,.29),'dog':(.25,.155,.085),'cat':(.27,.255,.23),'jaguar':(.55,.37,.13),'tiger':(.67,.35,.095)}[kind]
 base=h*.68;rad=h*.205;heady=-length*.44;headz=h*(.72 if rodent else .86)
 # The rib cage narrows into a tucked abdomen and rises into scapulae, rather than three balls.
 loft('Spine and tapered rib cage',[(length*.44,base*.98,rad*.45,rad*.67),(length*.31,base,rad*.91,rad*.92),(length*.16,base*.97,rad*.76,rad*.72),(-length*.02,base,rad,rad),(-length*.20,base*1.03,rad*.92,rad*1.10),(-length*.30,base*1.07,rad*.70,rad*.85)],fur,palette)
 sphere('Sternum',(0,-length*.24,base-rad*.30),(rad*.64,rad*.85,rad*.80),fur,c=palette,segments=24,rings=16)
 # Sloped neck, wedge-shaped cheekbones, long canine nose / short feline muzzle / pointed rat snout.
 tube('Muscular neck',[(0,-length*.26,base),(0,heady+length*.045,headz-rad*.20),(0,heady,headz)],[rad*.72,rad*.65,rad*.62],fur,c=palette,sides=24)
 snout=.12 if rodent else .075 if feline else .20
 snout*=length
 loft('Cranium cheek and nasal bridge',[(heady+length*.11,headz,rad*.45,rad*.62),(heady+length*.05,headz,rad*.64,rad*.73),(heady-length*.025,headz-rad*.03,rad*.61,rad*.56),(heady-length*.07,headz-rad*.13,rad*(.42 if feline else .37),rad*.33),(heady-length*.07-snout,headz-rad*.23,rad*(.30 if feline else .17),rad*.20)],fur,palette)
 # Raised brows and shoulder blades supply readable landmarks in side light.
 for side in [-1,1]:
  sphere('Scapula',(side*rad*.70,-length*.22,base+rad*.10),(rad*.42,length*.12,rad*.8),fur,c=palette,segments=20,rings=14)
  sphere('Brow',(side*rad*.51,heady-length*.018,headz+rad*.15),(rad*.19,rad*.4,rad*.15),fur,c=palette,segments=16,rings=10)
 # Unite the sculpt, retain enough surface resolution for an organic silhouette.
 parts=[o for o in bpy.data.objects if o.type=='MESH'];bpy.ops.object.select_all(action='DESELECT')
 for o in parts:o.select_set(True)
 bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();body=bpy.context.object
 re=body.modifiers.new('Connected anatomical sculpt','REMESH');re.mode='VOXEL';re.voxel_size=h/95;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=body.modifiers.new('Sculpt polish','SMOOTH');sm.factor=.35;sm.iterations=3;bpy.ops.object.modifier_apply(modifier=sm.name)
 de=body.modifiers.new('Game surface','DECIMATE');de.ratio=min(1,7200/max(1,len(body.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 body.data.materials.clear()
 for a in list(body.data.color_attributes):body.data.color_attributes.remove(a)
 finish(body,fur,c=palette,smooth=True);tagged={body:'body'};bonespec={}
 for li,l in enumerate(body.data.loops):
  co=body.matrix_world@body.data.vertices[l.vertex_index].co
  underside=max(0,min(1,(base-rad*.20-co.z)/(rad*.9)))
  saddle=max(0,min(1,(co.z-base)/(rad*.8)))
  shade=1-saddle*.27
  if big:
   marking=(sin(co.y*35+sin(co.z*22)*1.4)> .68) if kind=='tiger' else (sin(co.y*48)*sin(co.z*43+cos(co.y*18))>.56)
   if marking:shade*=.20
  if kind=='cat' and sin(co.y*53+co.z*20)>.7:shade*=.65
  body.data.color_attributes['Color'].data[li].color=(*[min(1,c*shade*(1-underside*.65)+.48*underside*.65) for c in palette],1)
 # Articulated upper arm, elbow, wrist and paw. Hind legs have a forward knee and rear hock.
 for label,y in [('front',-length*.24),('hind',length*.29)]:
  for side in [-1,1]:
   x=side*rad*.72;n=label+('L' if side<0 else 'R')
   hip=(x,y,base);knee=(x,y+(length*.13 if label=='front' else -length*.15),h*.35)
   ankle=(x,y+(length*.055 if label=='front' else length*.09),h*.13);foot=(x,y-length*.025,h*.045)
   bonespec[n]=(hip,knee,'body');bonespec[n+'Lower']=(knee,ankle,n);bonespec[n+'Paw']=(ankle,foot,n+'Lower')
   # Muscled upper leg blends against the flank; lower leg has a distinctly slimmer profile.
   o=tube('Upper limb',[hip,tuple((hip[i]+knee[i])*.5 for i in range(3)),knee],[rad*(.46 if label=='hind' else .32),rad*.29,rad*.19],fur,c=palette,sides=16);tagged[o]=n
   o=tube('Forearm and hock',[knee,ankle,foot],[rad*.19,rad*.095,rad*.10],fur,c=palette,sides=14);tagged[o]=n+'Lower'
   o=sphere('Metacarpal paw',(x,foot[1]-h*.02,h*.035),(rad*.22,rad*.36,h*.034),fur,c=palette,segments=16,rings=10);tagged[o]=n+'Paw'
   for j in range(3):
    o=sphere('Separated toe',(x+(j-1)*rad*.13,foot[1]-rad*.26,h*.025),(rad*.076,rad*.15,h*.023),fur,c=palette,segments=10,rings=6);tagged[o]=n+'Paw'
    o=tube('Claw',[(x+(j-1)*rad*.13,foot[1]-rad*.35,h*.025),(x+(j-1)*rad*.13,foot[1]-rad*.45,h*.013)],[rad*.034,.0006],detail,c=(.18,.15,.10),sides=6);tagged[o]=n+'Paw'
 for side in [-1,1]:
  x=side*rad*.57
  if rodent:o=sphere('Thin rounded ear',(x,heady+rad*.21,headz+rad*.69),(rad*.38,rad*.085,rad*.45),detail,c=(.40,.245,.19),segments=24,rings=16)
  else:
   # Curved ear cup with an inner recess and thick fur edge.
   eh=1.18 if kind=='fox' else .98 if not big else .62
   verts=[(x-side*rad*.30,heady+rad*.10,headz+rad*.34),(x+side*rad*.30,heady+rad*.10,headz+rad*.34),(x+side*rad*.17,heady+rad*.25,headz+rad*eh),(x,heady+rad*.40,headz+rad*.56),(x,heady+rad*.055,headz+rad*.55)]
   o=mesh('Sculpted ear cup',verts,[(0,4,2),(4,1,2),(0,3,1),(0,2,3),(1,3,2)],fur,c=palette,smooth=True)
  tagged[o]='head'
  if not rodent:
   o=mesh('Ear concha',[(x-side*rad*.20,heady+rad*.055,headz+rad*.43),(x+side*rad*.20,heady+rad*.055,headz+rad*.43),(x+side*rad*.14,heady+rad*.18,headz+rad*(eh-.15)),(x,heady+rad*.035,headz+rad*.55)],[(0,3,2),(3,1,2)],detail,c=(.14,.085,.065),smooth=True);tagged[o]='head'
  ey=(side*rad*.565,heady-rad*.29,headz+rad*.10)
  o=sphere('Recessed eye socket',ey,(rad*.14,rad*.19,rad*.14),detail,c=(.028,.022,.018),segments=20,rings=12);tagged[o]='head'
  o=sphere('Amber iris',(ey[0]+side*rad*.024,ey[1]-rad*.08,ey[2]),(rad*.079,rad*.115,rad*.075),detail,c=(.24,.15,.044) if not rodent else (.027,.024,.022),segments=20,rings=12);tagged[o]='head'
  o=sphere('Pupil',(ey[0]+side*rad*.035,ey[1]-rad*.13,ey[2]),(rad*.028,rad*.035,rad*.06),detail,c=(.007,.009,.008),segments=12,rings=8);tagged[o]='head'
  nosey=heady-length*.07-snout
  # The mouth line follows the actual underside of the muzzle, with a lower jaw, lips and tiny fangs.
  o=tube('Dark lip crease',[(side*rad*.48,heady-length*.06,headz-rad*.38),(side*rad*.27,nosey+snout*.38,headz-rad*.37),(side*rad*.15,nosey,headz-rad*.35)],[rad*.024]*3,detail,c=(.045,.025,.018),sides=8);tagged[o]='head'
  if not rodent:
   o=tube('Canine tooth',[(side*rad*.30,nosey+snout*.42,headz-rad*.38),(side*rad*.28,nosey+snout*.39,headz-rad*.50)],[rad*.033,.0006],detail,c=(.58,.53,.41),sides=8);tagged[o]='head'
  if feline or rodent:
   for j in range(4):
    o=tube('Fine whisker',[(side*rad*.3,nosey+snout*.4,headz-rad*.29),(side*rad*(1.2+j*.12),nosey+snout*(.1+j*.20),headz+rad*(.02-j*.14))],[h*.0008,h*.0003],detail,c=(.40,.36,.28),sides=3);tagged[o]='head'
 o=sphere('Nose leather',(0,nosey-rad*.025,headz-rad*.23),(rad*(.29 if feline else .19),rad*.095,rad*.14),detail,c=(.042,.028,.021),segments=24,rings=14);tagged[o]='head'
 # A tapering tail and silhouette fur tufts, without transparent fur-card sorting costs.
 tailpoints=[(0,length*.40,base),(.04,length*.64,base*.64),(.07,length*.91,base*.28),(.11,length*1.14,h*.09),(.14,length*1.26,h*.11)] if rodent or feline else [(0,length*.41,base),(.045,length*.62,base*.83),(.10,length*.82,base*.60),(.12,length*.98,base*.42)]
 radii=[rad*.12,rad*.095,rad*.07,rad*.04,.001] if rodent else [rad*.21,rad*.17,rad*.12,rad*.09,.003] if feline else [rad*.38,rad*.46,rad*.34,.004]
 o=tube('Flexible tapering tail',tailpoints,radii,detail if rodent else fur,c=(.35,.23,.18) if rodent else palette,sides=20);tagged[o]='tail'
 if kind=='fox':
  for li,l in enumerate(o.data.loops):
   if l.vertex_index>=40:o.data.color_attributes['Color'].data[li].color=(.62,.59,.50,1)
 if not rodent:
  for side in [-1,1]:
   for k in range(7):
    y=-length*.23+k*length*.035;z=base+rad*(.65-.09*k);x=side*rad*.94
    o=mesh('Guard hair silhouette',[(x-side*rad*.08,y,z),(x,y+length*.08,z-rad*.14),(x+side*rad*.12,y+length*.065,z-rad*.11)],[(0,1,2),(2,1,0)],fur,c=palette);tagged[o]='body'
 # Bind every vertex with normalized weights; smooth the neck transition into the head.
 for o,b in tagged.items():
  vg=o.vertex_groups.new(name=b);vg.add(list(range(len(o.data.vertices))),1,'REPLACE')
  if b=='body':
   hg=o.vertex_groups.new(name='head')
   for v in o.data.vertices:
    co=o.matrix_world@v.co;w=max(0,min(1,(-co.y-length*.28)/(length*.11)))
    if w:vg.add([v.index],1-w,'REPLACE');hg.add([v.index],w,'REPLACE')
 bpy.ops.object.select_all(action='DESELECT')
 for o in tagged:o.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join();body=bpy.context.object;body.name='mesh_foe_'+kind
 body.data.validate();body.data.update();bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 armdata=bpy.data.armatures.new(kind+' anatomical skeleton');arm=bpy.data.objects.new(kind+' rig',armdata);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 root=armdata.edit_bones.new('body');root.head=(0,0,base);root.tail=(0,0,base+h*.18)
 head=armdata.edit_bones.new('head');head.head=(0,-length*.28,base+rad*.4);head.tail=(0,heady,headz);head.parent=root
 tail=armdata.edit_bones.new('tail');tail.head=tailpoints[0];tail.tail=tailpoints[1];tail.parent=root
 for n,(a,b,parent) in bonespec.items():bone=armdata.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=armdata.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');mod=body.modifiers.new('Articulated deformation','ARMATURE');mod.object=arm;body.parent=arm
 bpy.context.scene.render.fps=24;arm.animation_data_create()
 for clip in ['idle','walk','attack','hit','death']:
  action=bpy.data.actions.new(clip);arm.animation_data.action=action;count=24 if clip in ['idle','walk'] else 16
  for f in range(0,count+1,2):
   phase=f/count*math.tau
   for n,p in arm.pose.bones.items():
    p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.location=(0,0,0)
    if clip=='walk':
     if n in bonespec:
      leg=n.replace('Lower','').replace('Paw','');s=sin(phase+(pi if leg in ['frontR','hindL'] else 0))
      p.rotation_euler.x=s*.31 if n==leg else max(0,-s)*.42 if n.endswith('Lower') else -s*.15
     if n=='body':p.location.z=cos(phase*2)*h*.009
     if n=='head':p.rotation_euler.x=sin(phase)*.035
     if n=='tail':p.rotation_euler.y=sin(phase)*.16
    elif clip=='idle':
     if n=='body':p.location.z=sin(phase)*h*.004
     if n=='head':p.rotation_euler.y=sin(phase)*.035
     if n=='tail':p.rotation_euler.y=sin(phase)*.065
    elif clip=='attack':
     k=sin(f/count*pi)
     if n=='head':p.rotation_euler.x=-k*.26
     if n=='body':p.location.y=-k*length*.12;p.rotation_euler.x=-k*.10
     if n.endswith('Lower'):p.rotation_euler.x=k*.20
    elif clip=='hit':
     if n=='body':p.rotation_euler.y=sin(f/count*pi)*.18;p.location.y=sin(f/count*pi)*length*.05
    elif clip=='death':
     if n=='body':p.rotation_euler.y=min(1,f/(count*.7))*1.5;p.location.z=-min(1,f/(count*.7))*h*.30
     if n.endswith('Lower'):p.rotation_euler.x=min(1,f/count)*.5
    p.keyframe_insert(data_path='rotation_euler',frame=f);p.keyframe_insert(data_path='location',frame=f)
  arm.animation_data.action=None;track=arm.animation_data.nla_tracks.new();track.name=clip;strip=track.strips.new(clip,0,action);strip.action_frame_end=count;track.mute=True
 for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.location=(0,0,0)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body;arm.rotation_euler.z=pi
 bpy.ops.export_scene.gltf(filepath=str(OUT/('mesh_foe_'+kind+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':'mesh_foe_'+kind,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(armdata.bones),'clips':['idle','walk','attack','hit','death']})
manifest=SOURCE/'creature-manifest.json'
records={r['name']:r for r in json.loads(manifest.read_text())} if manifest.exists() else {}
records.update({r['name']:r for r in REPORT})
manifest.write_text(json.dumps([records['mesh_foe_'+k] for k in ALL_KINDS if 'mesh_foe_'+k in records],indent=2));print('CREATURES COMPLETE',REPORT)
