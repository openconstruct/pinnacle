"""Articulated arthropods, wing membranes and reptiles. Original Pinnacle art."""
from pathlib import Path
exec((Path(__file__).parent/'build_assets.py').read_text().split('# BARREL:')[0])
from math import sin,cos,pi
import sys
exec((Path(__file__).parent/'reptile_sculpt.py').read_text())
exec((Path(__file__).parent/'bat_sculpt.py').read_text())
exec((Path(__file__).parent/'spider_sculpt.py').read_text())
exec((Path(__file__).parent/'scorpion_sculpt.py').read_text())
exec((Path(__file__).parent/'ant_sculpt.py').read_text())
exec((Path(__file__).parent/'beetle_sculpt.py').read_text())
REPORT=[]
FOOTPRINT={'spider': 0.6256, 'scorpion': 0.6075, 'ant': 0.8073, 'giantbeetle': 1.2413, 'bat': 0.7017, 'newt': 0.3479, 'gecko': 0.3875, 'iguana': 1.1599}
chitin=mat('creature_chitin',(.11,.085,.057),.1,.38);scales=mat('creature_scale',(.22,.25,.12),0,.75);membrane=mat('creature_membrane',(.18,.11,.085),0,.8)

def bind(o,b):
 vg=o.vertex_groups.new(name=b);vg.add(list(range(len(o.data.vertices))),1,'REPLACE');objects.append(o);return o

def joint(n,a,b,parent='body'):bones[n]=(a,b,parent)
ALL_KINDS=['spider','scorpion','ant','giantbeetle','bat','newt','gecko','iguana']
selected=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ALL_KINDS
if any(k not in ALL_KINDS for k in selected):raise ValueError('Unknown bestiary species')
for kind in selected:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);objects=[];bones={};wing=kind=='bat';reptile=kind in ['newt','gecko','iguana'];spider=kind=='spider';scorpion=kind=='scorpion';ant=kind=='ant';beetle=kind=='giantbeetle'
 rootz=.22 if not wing else 0;bodymat=scales if reptile else fur if wing else chitin
 col=(.2,.25,.12) if reptile else (.20,.13,.09) if wing else (.065,.049,.036) if spider else (.16,.12,.065)
 if wing:
  build_bat()
 elif spider:
  build_spider()
 elif scorpion:
  build_scorpion()
 elif ant:
  build_ant()
 elif beetle:
  build_beetle()
 elif reptile:
  build_reptile(kind)
 else:raise RuntimeError('No creature geometry builder')
 bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();body=bpy.context.object;body.name='mesh_foe_'+kind;bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ad=bpy.data.armatures.new(kind+' skeleton');arm=bpy.data.objects.new(kind+' rig',ad);bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT');root=ad.edit_bones.new('body');root.head=(0,0,rootz);root.tail=(0,0,rootz+.12)
 for n,(a,b,parent) in bones.items():bone=ad.edit_bones.new(n);bone.head=a;bone.tail=b;bone.parent=ad.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');mod=body.modifiers.new('Anatomical animation','ARMATURE');mod.object=arm;body.parent=arm;bpy.context.scene.render.fps=24;arm.animation_data_create()
 for clip in ['idle','walk','attack','hit','death']:
  action=bpy.data.actions.new(clip);arm.animation_data.action=action;count=24 if clip in ['idle','walk'] else 16
  for f in range(0,count+1,2):
   phase=f/count*math.tau
   for n,p in arm.pose.bones.items():
    p.rotation_mode='XYZ';p.rotation_euler=(0,0,0);p.rotation_quaternion=Quaternion();p.location=(0,0,0)
    if reptile:pose_reptile(p,n,clip,phase,f/count)
    elif wing:pose_bat(p,n,clip,phase,f/count)
    elif spider:pose_spider(p,n,clip,phase,f/count)
    elif scorpion:pose_scorpion(p,n,clip,phase,f/count)
    elif ant:pose_ant(p,n,clip,phase,f/count)
    elif beetle:pose_beetle(p,n,clip,phase,f/count)
    else:raise RuntimeError('No creature pose builder')
    p.keyframe_insert(data_path='rotation_quaternion' if wing or spider or scorpion or ant or beetle else 'rotation_euler',frame=f);p.keyframe_insert(data_path='location',frame=f)
   if (reptile and clip in ['death','walk']) or (wing and clip=='death') or spider or scorpion or ant or beetle:
    bpy.context.scene.frame_set(f);bpy.context.view_layer.update()
    evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    ground=min((evaluated.matrix_world@v.co).z for v in evaluated.data.vertices)
    p=arm.pose.bones['body'];p.location+=p.bone.matrix_local.to_3x3().inverted()@Vector((0,0,.002-ground));p.keyframe_insert(data_path='location',frame=f)
  arm.animation_data.action=None;tr=arm.animation_data.nla_tracks.new();tr.name=clip;strip=tr.strips.new(clip,0,action);strip.action_frame_end=count;tr.mute=True
 for p in arm.pose.bones:p.rotation_euler=(0,0,0);p.rotation_quaternion=Quaternion();p.location=(0,0,0)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=body;arm.rotation_euler.z=pi
 # Preserve established species footprint; the renderer's 20 percent foe boost still applies.
 print('SURFACE TRIANGLES',kind,sum(len(p.vertices)-2 for p in body.data.polygons))
 if (wing or spider or scorpion or ant or beetle) and sum(len(p.vertices)-2 for p in body.data.polygons)>=15000:raise RuntimeError('Creature triangle budget exceeded')
 extent=max(max(v.co[i] for v in body.data.vertices)-min(v.co[i] for v in body.data.vertices) for i in [0,1]);arm.scale=(FOOTPRINT[kind]/extent,)*3
 bpy.ops.export_scene.gltf(filepath=str(OUT/('mesh_foe_'+kind+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_extras=True)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':'mesh_foe_'+kind,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(ad.bones),'clips':['idle','walk','attack','hit','death']})
manifest=SOURCE/'bestiary-manifest.json'
records={r['name']:r for r in json.loads(manifest.read_text())} if manifest.exists() else {}
records.update({r['name']:r for r in REPORT})
manifest.write_text(json.dumps([records['mesh_foe_'+k] for k in ALL_KINDS if 'mesh_foe_'+k in records],indent=2));print('BESTIARY COMPLETE',REPORT)
