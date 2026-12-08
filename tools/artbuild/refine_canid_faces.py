"""Refine the existing licensed canid bodies without replacing their authored rig.

Run after adopt_canids.py, or alone using the retained body/rig baselines.
The unmodified source body/animation attribution remains in Fox-LICENSE.md.
"""
import bpy,bmesh,math,json
from pathlib import Path
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
R=Path(__file__).resolve().parents[2];SOURCE=R/'art/source';OUT=R/'art/mesh';REPORT=[]
BASE=SOURCE/'references/canid-base'
for kind in ['fox','jackal','wolf','dog']:
 # The retained baseline makes the pass repeatable, without stacking deformations.
 bpy.ops.wm.open_mainfile(filepath=str(BASE/(kind+'-rig.blend')))
 body=next(o for o in bpy.context.scene.objects if o.type=='MESH');arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 arm.animation_data.action=None
 for track in arm.animation_data.nla_tracks:track.mute=True
 for bone in arm.pose.bones:bone.matrix_basis=Matrix.Identity(4)
 bpy.context.view_layer.update();coat=body.data.materials[0]
 # Remove the previous detached eye/nose spheres, retaining source skin/UVs/weights.
 bm=bmesh.new();bm.from_mesh(body.data)
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=0],context='FACES')
 loose=[v for v in bm.verts if not v.link_faces]
 if loose:bmesh.ops.delete(bm,geom=loose,context='VERTS')
 bm.to_mesh(body.data);bm.free();body.data.materials.clear();body.data.materials.append(coat);body.data.update()
 body.data.calc_loop_triangles();original_points=[v.co.copy() for v in body.data.vertices];original_triangles=[tuple(t.vertices) for t in body.data.loop_triangles]
 original_uvs=[[Vector((*body.data.uv_layers.active.data[li].uv,0)) for li in t.loops] for t in body.data.loop_triangles]
 source_surface=BVHTree.FromPolygons(original_points,original_triangles)
 original_top=max(p.z for p in original_points)
 def coat_uv(target):
  p,n,index,d=source_surface.find_nearest(Vector(target));t=original_triangles[index]
  uv=barycentric_transform(p,*[original_points[i] for i in t],*original_uvs[index]);return (uv.x,uv.y)
 # Replace the broad source forehead/ear blocks with a fitted canine skull.
 # Retain the body and its UVs; the new skull samples the licensed source atlas.
 factor={'fox':.90,'jackal':.94,'wolf':1.015,'dog':1.045}[kind]
 original_weights=[{g.group:g.weight for g in v.groups} for v in body.data.vertices]
 group_names=[g.name for g in body.vertex_groups]
 for v in body.data.vertices:
  p=v.co
  # Keep the original closed body. Fold its old head into the owned skull volume,
  # so the voxel union preserves limbs, chest and tail without an open cut.
  if p.y<-34 and p.z>45:
   t=max(0,min(1,(-p.y-34)/4));t=t*t*(3-2*t)
   center=59.5-max(0,min(4.0,(-p.y-48)*.24))
   p.x*=1-t*.80;p.z=p.z*(1-t*.88)+center*t*.88
   if p.y<-65.4:p.y=-65.4+(p.y+65.4)*.12
  if p.y<-18 and p.z>61:
   fade=max(0,min(1,(-p.y-18)/10));fade=fade*fade*(3-2*fade)
   t=max(0,min(1,(p.z-61)/4));roof=64.0+.8*math.exp(-((p.y+33)/8)**2)
   p.z=p.z*(1-t*fade)+min(p.z,roof)*t*fade
 body.data.update()
 # A broad cranial vault and cheek mass end at a visible nasal stop.
 # The narrower muzzle projects from that head instead of continuing one cone.
 sections=[(-18,40.0,10.5,12.0),(-23,44.0,10.8,12.0),(-30.5,53.0,9.0,10.0),
  (-37,59.2,9.3,8.4),(-42,60.0,9.7,8.0),(-46,59.8,9.0,7.3),
  (-48.8,58.7,7.0,5.4),(-51.5,57.2,4.9,3.4),(-56,55.9,4.2,2.7),
  (-61.2,55.4,3.0,2.1),(-65.7,55.5,1.8,1.5)]
 verts=[];faces=[];sides=32
 for j in range(len(sections)-1):
  a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
  for sub in range(4):
   t=sub/4;q=[.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(4)]
   y,z,rx,rz=q
   for i in range(sides):
    angle=i*math.tau/sides;cx=math.cos(angle);cz=math.sin(angle)
    cx=math.copysign(abs(cx)**.84,cx);cz=math.copysign(abs(cz)**.90,cz)
    if cz<-.80:cz=-.80+(cz+.80)*.55
    width_factor=1+(factor-1)*max(0,min(1,(-y-37)/7))
    verts.append((cx*rx*width_factor,y,z+cz*rz))
 y,z,rx,rz=sections[-1]
 for i in range(sides):angle=i*math.tau/sides;verts.append((math.cos(angle)*rx*factor,y,z+math.sin(angle)*rz))
 rings=len(verts)//sides
 for row in range(rings-1):
  for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))])
 data=bpy.data.meshes.new('Canine facial planes');data.from_pydata(verts,[],faces);data.update()
 skull=bpy.data.objects.new('Fitted canine skull and mandible',data);bpy.context.collection.objects.link(skull);skull.parent=arm;skull.matrix_parent_inverse=Matrix.Identity(4)
 data.materials.append(coat);data.uv_layers.new();uv=data.uv_layers.active
 for poly in data.polygons:
  poly.use_smooth=True
  for li in poly.loop_indices:
   p=data.vertices[data.loops[li].vertex_index].co
   t=max(0,min(1,(59.1+abs(p.x)*.18-p.z)/2.3));cream=t*t*(3-2*t)
   # Continuous samples within the existing colored head island; no mirrored UV seam.
   uv.data[li].uv=(.76+.185*cream,.30+(p.z-59)*.0018+(p.y+49)*.0005)
 groups={i:skull.vertex_groups.new(name=n) for i,n in enumerate(group_names)}
 for v in data.vertices:
  p,n,index,d=source_surface.find_nearest(v.co);triangle=original_triangles[index]
  coefficients=barycentric_transform(p,*[original_points[i] for i in triangle],Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1)))
  weights={}
  for i,k in zip(triangle,coefficients):
   for g,w in original_weights[i].items():weights[g]=weights.get(g,0)+max(0,k)*w
  total=sum(weights.values())
  for g,w in weights.items():
   if w>1e-8:groups[g].add([v.index],w/total,'REPLACE')
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);skull.select_set(True);bpy.context.view_layer.objects.active=body;bpy.ops.object.join();body=bpy.context.object
 body.data.update();rest=[(v.co.copy(),v.normal.copy()) for v in body.data.vertices]
 for v,(p,n) in zip(body.data.vertices,rest):
  if p.y>-40 or p.z<54:continue
  socket=math.exp(-((abs(p.x)-8.3*factor)/1.4)**2-((p.y+46.7)/1.8)**2-((p.z-62.5)/1.3)**2)
  brow=math.exp(-((abs(p.x)-7.4*factor)/2.0)**4-((p.y+45.9)/2.2)**4-((p.z-64.1)/.9)**4)
  p-=n*socket*.22;p.z+=brow*.48;v.co=p
 body.data.update();bpy.context.view_layer.objects.active=body;body.select_set(True)
 # Fuse the retained body and owned head/neck into a continuous closed skin.
 # Restore UVs and normalized rig weights from the retained source after remeshing.
 bm=bmesh.new();bm.from_mesh(body.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(body.data);bm.free()
 re=body.modifiers.new('Continuous canine head and neck','REMESH');re.mode='VOXEL';re.voxel_size=.42;re.use_smooth_shade=True
 while body.modifiers[0]!=re:bpy.ops.object.modifier_move_up(modifier=re.name)
 bpy.ops.object.modifier_apply(modifier=re.name)
 sm=body.modifiers.new('Preserve cranial planes','SMOOTH');sm.factor=.20;sm.iterations=2
 while body.modifiers[0]!=sm:bpy.ops.object.modifier_move_up(modifier=sm.name)
 bpy.ops.object.modifier_apply(modifier=sm.name)
 mod=body.modifiers.new('Canid facial detail budget','DECIMATE');mod.ratio=min(1,10750/max(1,sum(len(p.vertices)-2 for p in body.data.polygons)))
 while body.modifiers[0]!=mod:bpy.ops.object.modifier_move_up(modifier=mod.name)
 bpy.ops.object.modifier_apply(modifier=mod.name)
 old_width=max(p.x for p in original_points)-min(p.x for p in original_points)
 new_width=max(v.co.x for v in body.data.vertices)-min(v.co.x for v in body.data.vertices)
 tail_start=45.0
 y_scale=(max(p.y for p in original_points)-tail_start)/(max(v.co.y for v in body.data.vertices)-tail_start)
 floor_offset=min(p.z for p in original_points)-min(v.co.z for v in body.data.vertices)
 for v in body.data.vertices:
  v.co.x*=old_width/new_width
  if v.co.y>tail_start:v.co.y=tail_start+(v.co.y-tail_start)*y_scale
  v.co.z+=floor_offset
 body.vertex_groups.clear();groups={i:body.vertex_groups.new(name=n) for i,n in enumerate(group_names)}
 for v in body.data.vertices:
  p,n,index,d=source_surface.find_nearest(v.co);triangle=original_triangles[index]
  coefficients=barycentric_transform(p,*[original_points[i] for i in triangle],Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1)))
  weights={}
  for i,k in zip(triangle,coefficients):
   for g,w in original_weights[i].items():weights[g]=weights.get(g,0)+max(0,k)*w
  keep=sorted(weights.items(),key=lambda g:g[1],reverse=True)[:4];total=sum(w for g,w in keep)
  for g,w in keep:
   if w>1e-8:groups[g].add([v.index],w/total,'REPLACE')
 for layer in list(body.data.uv_layers):body.data.uv_layers.remove(layer)
 body.data.uv_layers.new();uv=body.data.uv_layers.active
 for poly in body.data.polygons:
  poly.use_smooth=True
  for li in poly.loop_indices:
   p=body.data.vertices[body.data.loops[li].vertex_index].co
   if p.y<-8 and p.z>24:
    t=max(0,min(1,(59.1+abs(p.x)*.18-p.z)/2.3));cream=t*t*(3-2*t)
    uv.data[li].uv=(.76+.185*cream,.30+(p.z-59)*.0018+(p.y+49)*.0005)
   else:uv.data[li].uv=coat_uv(p)
 for a in list(body.data.color_attributes):body.data.color_attributes.remove(a)
 colors=body.data.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
 for c in colors.data:c.color=(1,1,1,1)
 body.data.update();surface=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(p.vertices) for p in body.data.polygons])
 def project(target,offset=0):p,n,index,d=surface.find_nearest(Vector(target));return p+n*offset
 detail=bpy.data.materials.new('creature_anatomical_mammal_detail_canid_'+kind);detail.use_nodes=True
 bsdf=detail.node_tree.nodes.get('Principled BSDF');bsdf.inputs['Base Color'].default_value=(1,1,1,1);bsdf.inputs['Roughness'].default_value=.7
 vc=detail.node_tree.nodes.new('ShaderNodeVertexColor');vc.layer_name='Color';detail.node_tree.links.new(vc.outputs['Color'],bsdf.inputs['Base Color'])
 objects=[]
 def finish(obj,color,rough=.75,fur=False):
  bpy.context.view_layer.objects.active=obj;obj.select_set(True);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);obj.select_set(False)
  # Feature coordinates are in the retained skin's local units, not meters.
  obj.parent=arm;obj.matrix_parent_inverse=Matrix.Identity(4);bpy.context.view_layer.update()
  obj.data.materials.append(coat if fur else detail)
  obj.data.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
  if not obj.data.uv_layers.active:obj.data.uv_layers.new()
  # Adding a CustomData layer can reallocate existing layers; acquire both after.
  uv=obj.data.uv_layers.active;c=obj.data.color_attributes['Color']
  for p in obj.data.polygons:
   p.use_smooth=True
   for li in p.loop_indices:
    c.data[li].color=(*color,1);uv.data[li].uv=(.765,.30+(obj.data.vertices[obj.data.loops[li].vertex_index].co.z-66)*.001) if fur else (rough,0)
  obj.vertex_groups.new(name='b_Head_05').add(list(range(len(obj.data.vertices))),1,'REPLACE');objects.append(obj);return obj
 def mesh(name,verts,faces,color,rough=.75,fur=False):
  data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj);return finish(obj,color,rough,fur)
 def sphere(name,loc,scale,color,rough=.75,segments=20,rings=10):
  bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=loc);obj=bpy.context.object;obj.name=name;obj.scale=scale;return finish(obj,color,rough)
 def tube(name,points,radii,color,rough=.75,sides=6):
  verts=[];faces=[]
  for i,p in enumerate(points):
   p=Vector(p);a=Vector(points[max(0,i-1)]);b=Vector(points[min(len(points)-1,i+1)]);direction=(b-a).normalized();n=direction.cross(Vector((0,0,1)))
   if n.length<.01:n=direction.cross(Vector((1,0,0)))
   n.normalize();q=direction.cross(n).normalized()
   for j in range(sides):verts.append(p+radii[i]*(math.cos(j*math.tau/sides)*n+math.sin(j*math.tau/sides)*q))
  for i in range(len(points)-1):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
  faces.extend([tuple(reversed(range(sides))),tuple(range((len(points)-1)*sides,len(points)*sides))]);return mesh(name,verts,faces,color,rough)
 for side in [-1,1]:
  target=Vector((side*8.5*factor,-46.7,62.6));p,n,index,d=surface.find_nearest(target)
  normals=[v.normal.copy()*math.exp(-(v.co-p).length_squared/1.2**2) for v in body.data.vertices if (v.co-p).length<2.6]
  n=sum(normals,Vector()).normalized() if normals else n
  tangent=n.cross(Vector((0,0,1))).normalized();up=n.cross(tangent).normalized();orientation=Matrix((tangent,up,n)).transposed().to_euler();r=1.15 if kind in ['fox','jackal'] else 1.25
  def orbit(target):
   hit,_,_,_=surface.ray_cast(Vector(target)+n*r*3,-n,r*6)
   return hit+n*.035 if hit is not None else project(target,.035)
  p=orbit(p)
  eye=sphere('Fitted canine corneal cap',p-n*r*.14,(r*.96,r*.69,r*.40),(.09,.055,.017),.23);eye.rotation_euler=orientation
  iris=sphere('Inset canine iris',p+n*r*.255,(r*.53,r*.39,r*.018),(.31,.145,.026) if kind!='dog' else (.17,.079,.020),.23,14,8);iris.rotation_euler=orientation
  pupil=sphere('Round canine pupil',p+n*r*.277,(r*.23,r*.25,r*.012),(.004,.006,.004),.23,12,8);pupil.rotation_euler=orientation
  pts=[orbit(p+tangent*math.cos(i*math.tau/24)*r+up*math.sin(i*math.tau/24)*r*.73) for i in range(25)]
  tube('Surface fitted canine eyelid',pts,[.095]*len(pts),(.035,.023,.015),.71)
  # Closed pinna with a curved concha and rolled fur margin, all on the head joint.
  root=project((side*5.4*factor,-42.5,65.0));root.z-=.20
  height=original_top-root.z;width={'fox':2.55,'jackal':2.65,'wolf':3.20,'dog':3.30}[kind]
  verts=[];faces=[];rows=9;cols=14
  for back in [False,True]:
   for row in range(rows+1):
    t=row/rows;span=width*max(.035,1-t)**(.70 if kind in ['fox','jackal'] else .60)
    for col in range(cols+1):
     u=col/cols*2-1;fold=(-2.6*t*t if kind=='dog' else .65*t)
     depth=1.0*(1-u*u)*math.sin(math.pi*t)+fold+(.42 if back else 0)
     anchor=project(root+Vector((u*width,0,0)),-.06)
     verts.append((root.x+u*span+side*t*.65+(anchor.x-root.x-u*width)*(1-t),root.y+depth+(anchor.y-root.y)*(1-t),anchor.z*(1-t)+original_top*t))
   offset=(rows+1)*(cols+1) if back else 0
   for row in range(rows):
    for col in range(cols):q=offset+row*(cols+1)+col;f=(q,q+1,q+cols+2,q+cols+1);faces.append(tuple(reversed(f)) if back else f)
  layer=(rows+1)*(cols+1);edges=list(range(cols+1))+[row*(cols+1)+cols for row in range(1,rows+1)]+list(reversed(range(rows*(cols+1),rows*(cols+1)+cols)))+[row*(cols+1) for row in range(rows-1,0,-1)]
  for i,a in enumerate(edges):b=edges[(i+1)%len(edges)];faces.append((a,b,b+layer,a+layer))
  ear=mesh('Furred cupped canine ear',verts,faces,(1,1,1),fur=True);ear.data.materials.append(detail)
  for poly in ear.data.polygons:
   if poly.index>=rows*cols:continue
   row=poly.index//cols;col=poly.index%cols
   if 1<=row<rows-1 and 1<=col<cols-1:
    poly.material_index=1
    for li in poly.loop_indices:ear.data.color_attributes['Color'].data[li].color=(.145,.076,.050,1);ear.data.uv_layers.active.data[li].uv=(.84,0)
  mouth=[(side*5.7*factor,-54.5,54.2),(side*3.4*factor,-59.9,53.8),(side*1.65,-64.1,54.4),(side*.55,-66.1,55.1)]
  tube('Fitted canine upper lip',[project(v,.035) for v in mouth],[.060,.058,.050,.042],(.025,.016,.012),.59,8)
 # A fleshy nasal cap, tiny nostrils and philtrum rather than a floating black bead.
 nose=project((0,-66.1,55.7));nose.y=-66.1
 sphere('Nasal leather cap',nose,(1.8,.70,.90),(.030,.021,.017),.46)
 for side in [-1,1]:sphere('Canine nostril',nose+Vector((side*1.02,-.62,.16)),(.30,.11,.20),(.007,.006,.005),.40,12,8)
 tube('Canine philtrum',[nose+Vector((0,-.56,-.68)),project((0,-65.1,54.4),.04)],[.050,.036],(.022,.013,.010),.59,8)
 # Join once: one coat batch plus one packed feature finish, preserving skin bindings.
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True)
 for obj in objects:obj.select_set(True)
 bpy.context.view_layer.objects.active=body;bpy.ops.object.join();body=bpy.context.object
 # Match the game's four-weight skinning in the editable source as well.
 for v in body.data.vertices:
  weights=sorted([(g.group,g.weight) for g in v.groups],key=lambda g:g[1],reverse=True)
  keep=weights[:4];total=sum(w for g,w in keep)
  for g,w in weights[4:]:body.vertex_groups[g].remove([v.index])
  for g,w in keep:body.vertex_groups[g].add([v.index],w/total,'REPLACE')
 body.data.validate();body.data.update();triangles=sum(len(p.vertices)-2 for p in body.data.polygons)
 if triangles>=15000:raise RuntimeError('Canid triangle budget exceeded: '+str(triangles))
 body['canidFaceRevision']=2;coat['canidFaceRevision']=2;detail['canidFaceDetail']=True
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True)
 if arm.parent:arm.parent.select_set(True)
 bpy.context.view_layer.objects.active=body
 bpy.ops.export_scene.gltf(filepath=str(OUT/('mesh_foe_'+kind+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_extras=True)
 bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(kind+'-rig.blend')))
 REPORT.append({'name':'mesh_foe_'+kind,'triangles':triangles,'bones':len(arm.data.bones),'clips':['idle','walk','attack','hit','death'],'source':'Khronos Fox / PixelMannen / tomkranis / AsoboStudio / scurest; original Pinnacle facial refinements'})
a=json.loads((SOURCE/'creature-manifest.json').read_text());by={r['name']:r for r in REPORT};(SOURCE/'creature-manifest.json').write_text(json.dumps([by.get(x['name'],x) for x in a],indent=2));(SOURCE/'canid-manifest.json').write_text(json.dumps(REPORT,indent=2));print('CANID FACES COMPLETE',REPORT)
