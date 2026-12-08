"""Adapt the licensed Khronos Fox reference into four Pinnacle canines.
Original model: PixelMannen; rig/animation: tomkranis; glTF conversion: AsoboStudio/scurest.
See art/source/references/Fox-LICENSE.md. Preserve the attribution with distributions.
"""
import bpy,bmesh,math,json
from pathlib import Path
from mathutils import Matrix,Vector,Quaternion
R=Path(__file__).resolve().parents[2];SOURCE=R/'art/source';OUT=R/'art/mesh';REPORT=[]
for kind,h,width in [('fox',.64,1),('jackal',.64,1.06),('wolf',.76,1.18),('dog',.76,1.22)]:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 bpy.ops.import_scene.gltf(filepath=str(SOURCE/'references/Fox.glb'))
 arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o.name=='fox')
 for track in list(arm.animation_data.nla_tracks):
  if track.name=='Run':arm.animation_data.nla_tracks.remove(track);continue
  label='idle' if track.name=='Survey' else 'walk';track.name=label
  for strip in track.strips:strip.name=label;strip.action.name=label
  track.mute=True
 arm.animation_data.action=None;arm.rotation_mode='XYZ'
 for bone in arm.pose.bones:bone.matrix_basis=Matrix.Identity(4)
 bpy.context.view_layer.update()
 # Weld duplicated triangle vertices before subdivision. UV loop islands and skin weights survive.
 bm=bmesh.new();bm.from_mesh(body.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001);bm.to_mesh(body.data);bm.free()
 bpy.context.view_layer.objects.active=body;body.select_set(True)
 sub=body.modifiers.new('Sculpted game surface','SUBSURF');sub.levels=2;sub.subdivision_type='CATMULL_CLARK'
 while body.modifiers[0]!=sub:bpy.ops.object.modifier_move_up(modifier=sub.name)
 bpy.ops.object.modifier_apply(modifier=sub.name)
 for p in body.data.polygons:p.use_smooth=True
 # Trim the oversized fox ears for the other breeds while retaining their weights/UVs.
 if kind!='fox':
  for v in body.data.vertices:
   if v.co.z>65 and abs(v.co.x)>3 and v.co.y< -25:v.co.z=65+(v.co.z-65)*(.8 if kind=='jackal' else .66)
 # Model the small facial features explicitly: subdivision softens the original
 # painted eyes/nose. All added vertices follow the existing head joint.
 features=[];feature_mats={}
 def feature(name,center,scale,color):
  bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,location=center)
  o=bpy.context.object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
  for p in o.data.polygons:p.use_smooth=True
  if color not in feature_mats:
   mat=bpy.data.materials.new('creature_detail_'+name);mat.diffuse_color=(*color,1);mat.use_nodes=True;mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*color,1);feature_mats[color]=mat
  o.data.materials.append(feature_mats[color])
  o.vertex_groups.new(name='b_Head_05').add(list(range(len(o.data.vertices))),1,'REPLACE');features.append(o)
 feature('nose',(0,-65,55),(2.3,1.8,1.35),(.018,.014,.012))
 for side in [-1,1]:
  feature('eyelid',(side*9,-52,61),(1.25,2,1.5),(.018,.014,.012))
  feature('iris',(side*9.9,-52.55,61),(.65,1.05,.85),(.46,.21,.035))
  feature('pupil',(side*10.38,-52.7,61),(.28,.62,.68),(.018,.014,.012))
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True)
 for o in features:o.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join()
 # Scale in meters; slight width changes give the larger breeds their heavier frame.
 bpy.context.view_layer.update();coords=[body.matrix_world@v.co for v in body.data.vertices];height=max(v.z for v in coords)-min(v.z for v in coords);scale=h/height
 arm.scale=(scale*width,scale,scale);arm.rotation_euler.z=0
 # The imported palette stays UV-authored. The client adds fur grain and species coloration.
 body.data.materials[0].name='canid_'+kind
 for m in body.data.materials:m.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.93
 body.name='mesh_foe_'+kind
 for clip in ['attack','hit','death']:
  action=bpy.data.actions.new(clip);arm.animation_data.action=action
  for f in range(0,17,2):
   u=f/16;k=math.sin(u*math.pi);arm.location=(0,0,0);arm.rotation_euler=(0,0,0)
   head=arm.pose.bones.get('b_Head_05');head.rotation_mode='QUATERNION';head.rotation_quaternion=Quaternion((1,0,0,0))
   if clip=='attack':arm.location.y=k*.08;arm.location.z=k*.025;head.rotation_quaternion=Quaternion((1,0,0),-k*.19)
   if clip=='hit':arm.location.y=-k*.055;arm.rotation_euler.x=k*.13
   if clip=='death':arm.rotation_euler.y=min(1,u/.75)*1.48;arm.location.z=min(1,u/.75)*h*.18
   arm.keyframe_insert(data_path='location',frame=f);arm.keyframe_insert(data_path='rotation_euler',frame=f);head.keyframe_insert(data_path='rotation_quaternion',frame=f)
  arm.animation_data.action=None;track=arm.animation_data.nla_tracks.new();track.name=clip;strip=track.strips.new(clip,0,action);strip.action_frame_end=16;track.mute=True
 arm.location=(0,0,0);arm.rotation_euler=(0,0,0)
 for bone in arm.pose.bones:bone.matrix_basis=Matrix.Identity(4)
 facing=bpy.data.objects.new('Canid -Z front',None);bpy.context.collection.objects.link(facing);facing.rotation_euler.z=math.pi;arm.parent=facing
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);facing.select_set(True);bpy.context.view_layer.objects.active=body
 bpy.ops.export_scene.gltf(filepath=str(OUT/(body.name+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':body.name,'triangles':sum(len(p.vertices)-2 for p in body.data.polygons),'bones':len(arm.data.bones),'clips':['idle','walk','attack','hit','death'],'source':'Khronos Fox / PixelMannen / tomkranis / AsoboStudio / scurest'})
a=json.loads((SOURCE/'creature-manifest.json').read_text());by={x['name']:x for x in REPORT};(SOURCE/'creature-manifest.json').write_text(json.dumps([by.get(x['name'],x) for x in a],indent=2));(SOURCE/'canid-manifest.json').write_text(json.dumps(REPORT,indent=2));print('CANIDS COMPLETE',REPORT)
