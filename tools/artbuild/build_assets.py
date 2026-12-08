"""Pinnacle's editable Blender asset workshop. Run: blender -b -t 4 --python tools/artbuild/build_assets.py
Coordinates: Blender Z-up, front -Y; glTF exporter converts to Y-up. No gameplay data.
"""
import bpy, math, random, json, os
from mathutils import Vector
from pathlib import Path
R=Path(__file__).resolve().parents[2]; OUT=R/'art/mesh'; SOURCE=R/'art/source'
rng=random.Random(7777); catalog=[]; reports=[]
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
 if c.name!='Collection':bpy.data.collections.remove(c)

def mat(name,color,metal=0,rough=.8):
 m=bpy.data.materials.new(name);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 v=m.node_tree.nodes.new('ShaderNodeVertexColor');v.layer_name='Color';m.node_tree.links.new(v.outputs['Color'],p.inputs['Base Color']);return m
wood=mat('workshop_wood',(.44,.29,.16));iron=mat('workshop_iron',(.22,.25,.27),.7,.5);stone=mat('workshop_stone',(.47,.46,.41));coal=mat('coal_mat',(.13,.08,.05));leather=mat('fp_wood',(.23,.14,.08));metal=mat('fp_metal',(.64,.69,.73),.75,.38);skin=mat('hand_skin',(.60,.34,.21));cuff=mat('hand_leather',(.16,.10,.06));fur=mat('creature_fur',(.31,.23,.16));detail=mat('creature_detail',(.20,.14,.12))

def finish(o,m,c=None,bevel=0,smooth=False):
 bpy.context.view_layer.objects.active=o;o.select_set(True)
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bevel:
  mod=o.modifiers.new('Crafted edge bevel','BEVEL');mod.width=bevel;mod.segments=1;bpy.ops.object.modifier_apply(modifier=mod.name)
 o.data.materials.append(m)
 if smooth:
  for p in o.data.polygons:p.use_smooth=True
 # Metric UVs keep wood grain consistent across board widths; never stretch a whole plank photograph onto a small face.
 uv=o.data.uv_layers.active or o.data.uv_layers.new()
 for p in o.data.polygons:
  n=p.normal;axis=max(range(3),key=lambda a:abs(n[a]))
  for li in p.loop_indices:
   co=o.data.vertices[o.data.loops[li].vertex_index].co
   uv.data[li].uv=([co.y,co.z] if axis==0 else [co.x,co.z] if axis==1 else [co.x,co.y])
 col=o.data.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
 base=c or m.diffuse_color[:3] # explicit palettes supplied below
 if c is None:base=m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value[:3]
 variation=rng.uniform(.9,1.08)
 for p in o.data.polygons:
  for li in p.loop_indices:
   v=o.data.vertices[o.data.loops[li].vertex_index].co
   wear=1+.025*math.sin(v.x*83+v.y*51+v.z*77)
   col.data[li].color=(*[min(1,max(0,x*variation*wear)) for x in base],1)
 o.select_set(False);return o

def box(name,loc,dim,m,bevel=.012,c=None):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name;o.scale=dim;return finish(o,m,c,bevel)
def mesh(name,verts,faces,m,c=None,bevel=0,smooth=False):
 g=bpy.data.meshes.new(name);g.from_pydata(verts,[],faces);g.update();o=bpy.data.objects.new(name,g);bpy.context.collection.objects.link(o);return finish(o,m,c,bevel,smooth)
def sphere(name,loc,scale,m,c=None,segments=16,rings=10):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,radius=1,location=loc);o=bpy.context.object;o.name=name;o.scale=scale;return finish(o,m,c,smooth=True)
def tube(name,points,radii,m,c=None,sides=8):
 verts=[];faces=[]
 for i,p in enumerate(points):
  p=Vector(p);a=Vector(points[max(0,i-1)]);b=Vector(points[min(len(points)-1,i+1)]);t=(b-a).normalized();n=t.cross(Vector((0,0,1)))
  if n.length<.01:n=t.cross(Vector((1,0,0)))
  n.normalize();q=t.cross(n).normalized()
  for j in range(sides):verts.append(p+radii[i]*(math.cos(j*math.tau/sides)*n+math.sin(j*math.tau/sides)*q))
 for i in range(len(points)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(reversed(range(sides))),tuple(range((len(points)-1)*sides,len(points)*sides))]);return mesh(name,verts,faces,m,c,smooth=True)
def ring(name,r,z,thick,m,c=None,sides=24):
 pts=[(r*math.cos(a*math.tau/sides),r*math.sin(a*math.tau/sides),z) for a in range(sides+1)];return tube(name,pts,[thick]*(sides+1),m,c,sides=6)
def rivet(loc,r=.015):return sphere('Hand-forged rivet',loc,(r,r,r*.5),iron,segments=8,rings=4)
def start(name):
 global before
 before=set(bpy.data.objects);return name

def save(name,animations=False):
 objects=[o for o in bpy.data.objects if o not in before and o.type=='MESH'];bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();o=bpy.context.object;o.name=name
 # Identical material slots consolidate on export. Use exactly one primitive per finish.
 bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR');bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
 bpy.ops.object.modifier_add(type='TRIANGULATE');bpy.ops.object.modifier_apply(modifier=o.modifiers[-1].name)
 if name.startswith('mesh_fp_hand_'):
  o.shape_key_add(name='Basis')
  for pose in ['pose_open','pose_cast']:
   key=o.shape_key_add(name=pose)
   for v in o.data.vertices:
    for membership in v.groups:
     label=o.vertex_groups[membership.group].name
     if not label.startswith('finger_'):continue
     _,finger,ringindex=label.split('_');i=int(finger);ri=int(ringindex)
     x=(i-1.5)*.017;length=[.044,.05,.047,.036][i]
     old=[(x,0,.024),(x,-.004,.024+length*.43),(x,-.02,.024+length*.50),(x,-.028,.028),(x,-.020,.013)][ri]
     t=[0,.34,.65,.85,1][ri];new=(x*(1.22 if pose=='pose_cast' else 1),-.003,.024+length*t)
     key.data[v.index].co+=Vector(new)-Vector(old)
 bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',use_selection=True,export_yup=True,export_animations=animations,export_vertex_color='ACTIVE',export_all_vertex_colors=False)
 reports.append({'name':name,'triangles':len(o.data.polygons),'materials':len(set(o.data.materials)),'bytes':(OUT/(name+'.glb')).stat().st_size})
 c=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(c)
 for old in list(o.users_collection):old.objects.unlink(o)
 c.objects.link(o);o.location.x=(len(catalog)%8)*3;o.location.y=(len(catalog)//8)*3;catalog.append(o);o.select_set(False)

# BARREL: separate bowed staves, recessed lid, forged hoops, bung and rivets.
start('barrel')
for i in range(20):
 a=i*math.tau/20;v=[]
 for z,r in [(0,.29),(.12,.32),(.42,.37),(.73,.33),(.87,.29)]:
  for rr,aa in [(r-.025,a-.145),(r,a-.145),(r,a+.145),(r-.025,a+.145)]:v.append((rr*math.cos(aa),rr*math.sin(aa),z))
 faces=[(0,3,2,1),(16,17,18,19)]+[(k*4+j,k*4+(j+1)%4,(k+1)*4+(j+1)%4,(k+1)*4+j) for k in range(4) for j in range(4)]
 mesh('Bowed oak stave',v,faces,wood,bevel=.003)
for z,r in [(.12,.324),(.25,.356),(.68,.35),(.79,.316)]:
 # Flat band profile, rather than a round tube.
 v=[]
 for zz,rr in [(z-.024,r-.008),(z-.024,r+.005),(z+.024,r+.005),(z+.024,r-.008)]:
  for j in range(24):a=j*math.tau/24;v.append((rr*math.cos(a),rr*math.sin(a),zz))
 mesh('Forged hoop',v,[(q*24+j,q*24+(j+1)%24,((q+1)%4)*24+(j+1)%24,((q+1)%4)*24+j) for q in range(4) for j in range(24)],iron)
for i in range(5):
 x=(i-2)*.105; length=2*math.sqrt(max(0,.273**2-x*x));box('Recessed lid plank',(x,0,.849),(.101,length,.024),wood,.004)
sphere('Bung',(0,-.366,.44),(.05,.02,.05),wood,segments=12,rings=6);save('mesh_prop_barrel')

# CRATE: physical plank gaps and diagonal bracing on both broad faces.
start('crate')
for side in [-1,1]:
 for i in range(5):
  box('Oak face plank',((i-2)*.139,side*.349,.38),(.133,.035,.72),wood,.005)
  box('Oak end plank',(side*.349,(i-2)*.139,.38),(.035,.133,.72),wood,.005)
 for x in [-.31,.31]:box('Corner frame',(x,side*.38,.38),(.085,.075,.79),wood,.009)
 for z in [.055,.705]:box('Cross rail',(0,side*.385,z),(.74,.065,.08),wood,.007)
 brace=box('Diagonal brace',(0,side*.392,.38),(.075,.05,.84),wood,.007);brace.rotation_euler.y=side*.7
 for x in [-.29,.29]:
  for z in [.07,.7]:rivet((x,side*.425,z),.013)
for i in range(5):box('Top plank',((i-2)*.139,0,.75),(.132,.7,.04),wood,.005)
save('mesh_prop_crate')

# BRAZIER: curled wrought-iron tripod, slotted basket, a bed of individual coals.
start('brazier')
for a in [0,math.tau/3,math.tau*2/3]:
 ca,sa=math.cos(a),math.sin(a)
 tube('Splayed wrought leg',[(.31*ca,.31*sa,.02),(.34*ca,.34*sa,.07),(.19*ca,.19*sa,.25),(.12*ca,.12*sa,.73),(.23*ca,.23*sa,.89)],[.027,.027,.023,.023,.029],iron,sides=8)
 ring('Basket lower collar',.18,.86,.025,iron)
for i in range(12):
 a=i*math.tau/12;ca,sa=math.cos(a),math.sin(a)
 tube('Curled basket tine',[(.18*ca,.18*sa,.86),(.30*ca,.30*sa,1.02),(.36*ca,.36*sa,1.17),(.335*ca,.335*sa,1.24),(.29*ca,.29*sa,1.23)],[.017]*5,iron,sides=6)
ring('Basket rim',.345,1.17,.021,iron);ring('Basket belly',.278,.99,.019,iron)
for i in range(18):
 a=rng.random()*math.tau;r=math.sqrt(rng.random())*.27
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=(r*math.cos(a),r*math.sin(a),1.12+rng.random()*.035));o=bpy.context.object;o.name='Ember coal';o.scale=(.065,.075,.05);finish(o,coal,c=(.2,.065,.02))
save('mesh_prop_brazier')

# TABLE and CHAIR: joinery, separate boards, tapered legs and stretchers.
for kind in ['table','chair','lectern','bookshelf']:
 start(kind)
 if kind=='table':
  for i in range(6):box('Heavy tabletop plank',(0,(i-2.5)*.145,.86),(1.65,.139,.065),wood,.009)
  for x in [-.64,.64]:
   for y in [-.31,.31]:
    tube('Turned table leg',[(x,y,.015),(x,y,.09),(x,y,.64),(x,y,.83)],[.044,.054,.06,.063],wood,sides=8)
   box('End stretcher',(x,0,.22),(.066,.68,.08),wood,.008)
  for y in [-.33,.33]:box('Long apron',(0,y,.745),(1.36,.05,.14),wood,.008)
  box('Trestle stretcher',(0,0,.22),(1.3,.06,.075),wood,.006)
 elif kind=='chair':
  for x in [-.21,.21]:
   for y in [-.19,.19]:
    tube('Chair post',[(x,y,0),(x,y,.45),(x,y,1.02 if y>.0 else .5)],[.025,.035,.025],wood,sides=8)
   box('Side stretcher',(x,0,.19),(.035,.4,.045),wood,.004)
  for i in range(4):box('Seat board',((i-1.5)*.118,0,.48),(.11,.46,.045),wood,.007)
  for x in [-.12,0,.12]:box('Back slat',(x,.2,.79),(.07,.025,.44),wood,.007)
  box('Carved back rail',(0,.2,1.02),(.5,.07,.09),wood,.013)
 elif kind=='lectern':
  box('Foot',(0,0,.045),(.65,.55,.09),wood,.017);box('Stem',(0,0,.52),(.15,.16,1),wood,.012)
  top=box('Sloped reading desk',(0,0,1.03),(.75,.54,.06),wood,.012);top.rotation_euler.x=.32
  box('Book lip',(0,-.28,.96),(.76,.045,.07),wood,.009)
  box('Bound volume',(0,0,1.085),(.42,.29,.07),iron,.008,c=(.18,.08,.04))
 else:
  for x in [-.65,.65]:box('Bookcase stile',(x,0,1.13),(.085,.44,2.25),wood,.012)
  box('Back boards',(0,.185,1.13),(1.3,.035,2.18),wood,.009)
  for z in [.06,.6,1.14,1.68,2.22]:box('Shelf',(0,0,z),(1.37,.46,.055),wood,.008)
  for row in range(4):
   x=-.57
   while x<.58:
    w=rng.uniform(.055,.11);h=rng.uniform(.31,.45);color=rng.choice([(.28,.13,.08),(.16,.22,.21),(.35,.27,.14),(.18,.15,.19)])
    book=box('Leather-bound book',(x,0,row*.54+.09+h/2),(w,.28,h),iron,.004,c=color)
    for zz in [-.32,.28]:box('Raised binding',(x,-.147,row*.54+.09+h/2+zz*h),(w*.94,.012,.011),iron,0,c=(.48,.38,.23))
    x+=w+.014
 save('mesh_prop_'+kind)

# MASONRY and grave furnishings.
for kind in ['pillar','pillar_cracked','gravestone','rubble','bonepile','skull']:
 start(kind)
 if kind.startswith('pillar'):
  for z,w,h in [(.08,.9,.16),(.23,.77,.14),(2.8,.79,.16),(2.95,.9,.1)]:box('Dressed stone capital',(0,0,z),(w,w,h),stone,.024)
  for i in range(7):
   o=box('Ashlar pier course',(0,0,.47+i*.325),(.63,.63,.318),stone,.013)
   if kind.endswith('cracked'):o.rotation_euler.z=rng.uniform(-.025,.025)
 elif kind=='gravestone':
  box('Grave plinth',(0,0,.07),(.72,.33,.14),stone,.025)
  pts=[(-.28,0),(.28,0),(.28,.73),(.20,.9),(0,.98),(-.2,.9),(-.28,.73)];v=[(x,y,z+.12) for y in [-.075,.075] for x,z in pts];n=len(pts)
  mesh('Arched weathered headstone',v,[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],stone,bevel=.012)
  ringo=ring('Carved funerary medallion',.09,0,.009,stone,c=(.29,.28,.24));ringo.rotation_euler.x=math.pi/2;ringo.location=(0,-.082,.73)
 elif kind=='rubble':
  for i in range(9):
   bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=(rng.uniform(-.4,.4),rng.uniform(-.3,.3),.04));o=bpy.context.object;o.scale=(rng.uniform(.08,.23),rng.uniform(.08,.2),rng.uniform(.05,.12));finish(o,stone,c=(.37,.35,.3))
 else:
  bonecolor=(.69,.62,.44)
  if kind!='bonepile':
   sphere('Cranium',(0,.02,.115),(.12,.12,.13),stone,c=bonecolor)
   sphere('Jaw',(0,-.04,.052),(.084,.09,.045),stone,c=bonecolor)
   for x in [-.046,.046]:sphere('Eye socket',(x,-.085,.11),(.031,.025,.033),iron,c=(.035,.026,.017),segments=12,rings=6)
   sphere('Nasal cavity',(0,-.11,.075),(.013,.012,.021),iron,c=(.035,.026,.017),segments=8,rings=5)
   for i in range(6):box('Teeth',((i-2.5)*.016,-.11,.041),(.012,.014,.022),stone,.003,c=bonecolor)
  else:
   for i in range(8):
    a=rng.random()*math.tau;center=Vector((rng.uniform(-.3,.3),rng.uniform(-.2,.2),.04));d=Vector((math.cos(a),math.sin(a),.1))*.17
    tube('Old long bone',[center-d,center,center+d],[.028,.014,.025],stone,c=bonecolor,sides=8)
 save('mesh_prop_'+kind)

# First-person equipment: tapered diamond blade sections, forged guards, wrapped grips.
for kind in ['dagger','sword1h','sword2h','axe1h','axe2h','mace','spear2h','wand','knuckles','bow','longbow','crossbow']:
 start(kind)
 # Build Blender Z-up weapons; rotate to legacy glTF -Z tip convention before save.
 if kind in ['dagger','sword1h','sword2h','spear2h']:
  length={'dagger':.31,'sword1h':.78,'sword2h':1.12,'spear2h':.28}[kind];width={'dagger':.04,'sword1h':.05,'sword2h':.063,'spear2h':.042}[kind];base=1.08 if kind=='spear2h' else .025
  v=[]
  for z,w,t in [(base,width,.009),(base+.09,width,.011),(base+length*.78,width*.58,.008),(base+length,.001,.001)]:v.extend([(-w,0,z),(0,-t,z),(w,0,z),(0,t,z)])
  mesh('Forged diamond-section blade',v,[(i*4+j,i*4+(j+1)%4,(i+1)*4+(j+1)%4,(i+1)*4+j) for i in range(3) for j in range(4)]+[(3,2,1,0),(12,13,14,15)],metal)
  if kind!='spear2h':
   tube('Swept crossguard',[(-.12,0,-.015),(-.08,0,.006),(0,0,.01),(.08,0,.006),(.12,0,-.015)],[.011,.014,.017,.014,.011],metal,sides=8)
   grip=.18 if kind=='sword2h' else .125
   tube('Leather grip',[(0,0,-grip),(0,0,-.015)],[.019,.017],leather,sides=12)
   for i in range(10):ring('Leather wrap',.019,-grip+i*grip/10,.0025,leather,c=(.30,.21,.12),sides=12)
   sphere('Faceted pommel',(0,0,-grip-.025),(.029,.023,.033),metal,segments=12,rings=6)
  else:
   tube('Ash shaft',[(0,0,-.17),(0,0,1.1)],[.02,.016],leather,sides=12);ring('Spear socket',.022,1.04,.008,metal,sides=12)
 elif kind.startswith('axe'):
  length=.7 if kind=='axe2h' else .48
  tube('Curved haft',[(0,0,-.13),(.015,0,.2),(0,0,length)],[.024,.02,.025],leather,sides=12)
  pts=[(-.035,length+.065),(.07,length+.07),(.19,length+.15),(.23,length+.06),(.24,length-.055),(.19,length-.16),(.07,length-.10),(-.035,length-.09)];v=[(x,y,z) for y in [-.015,.015] for x,z in pts];n=len(pts)
  mesh('Bearded axe head',v,[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],metal,bevel=.004)
  for i in range(8):ring('Grip wrap',.023,-.12+i*.017,.003,leather,sides=12)
 elif kind=='mace':
  tube('Mace handle',[(0,0,-.13),(0,0,.46)],[.022,.02],leather,sides=12)
  sphere('Mace core',(0,0,.48),(.054,.054,.09),metal,segments=12,rings=8)
  for i in range(6):
   a=i*math.tau/6;f=box('Flanged mace fin',(.045*math.cos(a),.045*math.sin(a),.49),(.074,.015,.15),metal,.005);f.rotation_euler.z=a
  ring('Mace collar',.03,.38,.012,metal,sides=12)
 elif kind=='wand':
  tube('Gnarled wand',[(0,0,-.08),(.008,0,.1),(-.012,0,.26),(0,0,.4)],[.019,.015,.019,.012],leather,sides=10)
  for z in [.0,.28,.34]:ring('Wand brass binding',.021,z,.006,metal,sides=12)
  sphere('Wand crystal',(0,0,.43),(.028,.024,.047),metal,segments=8,rings=4)
 elif kind=='knuckles':
  for i in range(4):
   r=ring('Knuckle finger hole',.023,0,.006,metal,sides=12);r.rotation_euler.x=math.pi/2;r.location.x=(i-1.5)*.046
  box('Knuckle bridge',(0,0,.027),(.19,.02,.022),metal,.007)
 elif kind in ['bow','longbow']:
  h=.46 if kind=='longbow' else .34
  tube('Recurved bow',[(-.035,0,-h),(-.10,0,-h*.77),(-.075,0,-h*.45),(0,0,0),(-.075,0,h*.45),(-.10,0,h*.77),(-.035,0,h)],[.008,.015,.018,.024,.018,.015,.008],leather,sides=10)
  tube('Bowstring',[(-.035,-.01,-h),(.075,-.01,0),(-.035,-.01,h)],[.0025]*3,metal,c=(.62,.53,.37),sides=4)
  for i in range(8):ring('Bow grip binding',.024,-.055+i*.014,.0025,leather,sides=12)
 else:
  box('Crossbow stock',(0,-.13,.02),(.055,.48,.065),leather,.011)
  tube('Steel prod',[(-.24,-.28,.03),(-.18,-.22,.03),(0,-.18,.03),(.18,-.22,.03),(.24,-.28,.03)],[.009,.012,.015,.012,.009],metal,sides=8)
  tube('Crossbow string',[(-.24,-.28,.03),(0,.02,.03),(.24,-.28,.03)],[.002]*3,metal,c=(.64,.57,.4),sides=4)
  box('Bolt rail',(0,-.13,.063),(.012,.4,.013),metal,.002);box('Trigger',(0,.025,-.028),(.012,.035,.042),metal,.003)
 objects=[o for o in bpy.data.objects if o not in before]
 if kind not in ['bow','longbow','crossbow']:
  # Blender +Z -> glTF -Z through -90° around X (Z -> +Y, Y-up export +Y -> -Z).
  from mathutils import Matrix
  rotation=Matrix.Rotation(-math.pi/2,4,'X')
  for o in objects:o.matrix_world=rotation @ o.matrix_world
 save('mesh_fp_'+kind)

for style in ['plank','paneled','barred']:
 start(style)
 # Round oak buckler, slightly dished; Blender Z upright -> glTF Y.
 radius=.34
 for i in range(7):
  x=(i-3)*.091;hh=math.sqrt(max(0,radius*radius-x*x))*2
  box('Buckler oak board',(x,.014,.0),(.087,.037,hh),leather,.006)
 rim=ring('Rolled iron rim',radius,0,.018,metal,sides=32);rim.rotation_euler.x=math.pi/2
 sphere('Shield boss',(0,-.028,0),(.095,.057,.095),metal,segments=20,rings=10)
 for i in range(12):
  a=i*math.tau/12;sphere('Shield rim rivet',(.312*math.cos(a),-.034,.312*math.sin(a)),(.009,.006,.009),metal,segments=8,rings=4)
 for z in [-.12,.12]:box('Back brace',(0,.046,z),(.52,.035,.043),metal,.006)
 tube('Leather hand strap',[(-.065,.065,-.065),(-.065,.13,0),(-.065,.065,.065)],[.018]*3,leather,sides=6)
 if style=='barred':box('Iron face bar',(0,-.043,0),(.035,.024,.6),metal,.006)
 if style=='paneled':
  for x in [-.14,.14]:box('Reinforcing face band',(x,-.04,0),(.025,.02,.53),metal,.005)
 save('mesh_fp_shield_'+style)

# Anatomical first-person grip: tapered wrist, palm mass, three curved phalanges per finger and a opposed thumb.
for side in ['L','R']:
 start(side);s=1 if side=='L' else -1
 sphere('Palm',(0,0,0),(.034,.023,.043),skin,segments=20,rings=12)
 tube('Forearm',[(0,.055,-.27),(0,.018,-.15),(0,0,-.044),(0,0,-.018)],[.039,.032,.024,.029],skin,sides=16)
 # Camera-facing knuckle row (-Blender Y becomes -glTF Z). Curl under the handle.
 for i in range(4):
  x=(i-1.5)*.017;length=[.044,.05,.047,.036][i];rad=[.008,.0085,.008,.007][i]
  pts=[(x,0,.024),(x,-.004,.024+length*.43),(x,-.02,.024+length*.50),(x,-.028,.028),(x,-.020,.013)]
  finger=tube('Curled finger',pts,[rad,rad*.97,rad*.91,rad*.83,rad*.63],skin,sides=10)
  for ri in range(5):
   group=finger.vertex_groups.new(name=f'finger_{i}_{ri}');group.add(list(range(ri*10,(ri+1)*10)),1,'REPLACE')
  sphere('Knuckle',(x,-.012,.031),(rad*1.05,.010,.012),skin,segments=12,rings=6)
 tube('Opposed thumb',[(s*.025,.0,-.014),(s*.041,-.006,.0),(s*.042,-.024,.016),(s*.025,-.033,.023)],[.013,.012,.01,.008],skin,sides=12)
 for z in [-.075,-.051,-.16,-.205]:
  r=ring('Leather wrist binding',.029,z,.007,cuff,sides=20);r.scale.y=.77
 tube('Leather vambrace',[(0,.04,-.235),(0,.02,-.13)],[.039,.035],cuff,sides=12)
 for x in [-.02,.02]:box('Cuff stitch',(x,-.025,-.061),(.004,.004,.025),cuff,.001,c=(.54,.40,.24))
 # Mesh merge preserves one skin and one cuff primitive. Hand local Y=vertical once exported.
 save('mesh_fp_hand_'+side)

SOURCE.mkdir(exist_ok=True);bpy.context.scene.world.color=(.15,.15,.15)
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'pinnacle-workshop.blend'))
(SOURCE/'workshop-manifest.json').write_text(json.dumps(reports,indent=2))
print('WORKSHOP COMPLETE',len(reports),'assets',sum(x['triangles'] for x in reports),'triangles')
