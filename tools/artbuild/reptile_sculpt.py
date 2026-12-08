"""Original connected newt/gecko/iguana sculpts, loaded by build_bestiary.py.

Uses the workshop's mesh/material helpers and preserves the 14-joint rig.
"""
from mathutils import noise, Matrix
from mathutils.bvhtree import BVHTree

def reptile_loft(sections, material, color, length):
 # Anatomical planes have narrow rounded transitions. Smooth shading alone
 # cannot turn an elliptical section into a shaped skull.
 corners=[(1.,-.10),(.83,.60),(.64,.90),(.46,1.),(-.46,1.),(-.64,.90),(-.83,.60),(-1.,-.10),(-.82,-.64),(-.62,-.86),(.62,-.86),(.82,-.64)]
 profile=[]
 for i,p in enumerate(corners):
  prev=corners[(i-1)%len(corners)];nxt=corners[(i+1)%len(corners)]
  start=[p[k]*.88+prev[k]*.12 for k in range(2)];end=[p[k]*.88+nxt[k]*.12 for k in range(2)]
  for t in [0,.5,1]:profile.append(tuple((1-t)**2*start[k]+2*(1-t)*t*p[k]+t*t*end[k] for k in range(2)))
  following=[nxt[k]*.88+p[k]*.12 for k in range(2)]
  profile.append(tuple((end[k]+following[k])*.5 for k in range(2)))
 verts=[];faces=[];sides=len(profile);steps=4
 def section(x,y,z,rx,rz):
  plane=max(0,min(1,(-y/length-.29)/.10));plane=plane*plane*(3-2*plane)
  for px,pz in profile:
   angle=math.atan2(pz,px);cx=cos(angle);cz=sin(angle)
   # A broad roof, sloping temples, cheek plane and flatter mandible replace
   # the dome. The neck/body/tail retain their organic elliptical sections.
   xx=cx*(1-plane)+px*plane;zz=cz*(1-plane)+pz*plane
   verts.append((x+xx*rx,y,z+zz*rz))
 for j in range(len(sections)-1):
  a=sections[max(0,j-1)];b=sections[j];c=sections[j+1];d=sections[min(len(sections)-1,j+2)]
  for sub in range(steps):
   t=sub/steps
   p=[.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t) for k in range(5)]
   x,y,z,rx,rz=p;rx=max(.0007,rx);rz=max(.0007,rz)
   section(x,y,z,rx,rz)
 x,y,z,rx,rz=sections[-1]
 section(x,y,z,rx,rz)
 rings=len(verts)//sides
 for row in range(rings-1):
  for i in range(sides):a=row*sides+i;b=row*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 # A shallow bowed nasal plate softens the end without restoring an egg-shaped
 # muzzle. Concentric sections carry a smooth transition across the front face.
 outer=list(range(sides));fx,fy,fz,_,_=sections[0]
 for radial in [.75,.50,.25]:
  inner=[]
  for i in range(sides):
   px,py,pz=verts[i];inner.append(len(verts))
   verts.append((fx+(px-fx)*radial,fy-length*.006*(1-radial*radial),fz+(pz-fz)*radial))
  for i in range(sides):j=(i+1)%sides;faces.append((outer[i],outer[j],inner[j],inner[i]))
  outer=inner
 center=len(verts);verts.append((fx,fy-length*.006,fz))
 for i in range(sides):faces.append((outer[i],outer[(i+1)%sides],center))
 faces.append(tuple(range((rings-1)*sides,rings*sides)))
 return mesh('Continuous muzzle neck trunk and tail',verts,faces,material,c=color,smooth=True)

def build_reptile(kind):
 global rootz
 ig=kind=='iguana';nt=kind=='newt'
 length=.72 if ig else .48 if not nt else .43
 width=.110 if ig else .070 if not nt else .055
 z=.145 if ig else .088 if not nt else .068;rootz=z
 pigment=(.24,.30,.13) if ig else (.53,.355,.17) if not nt else (.048,.066,.055)
 skin=mat('creature_anatomical_amphibian' if nt else 'creature_scale_'+kind,pigment,0,.43 if nt else .76)
 glass=mat('creature_anatomical_eye_'+kind,(.06,.04,.02),0,.21)
 # Nose -> cheek -> narrow neck -> broad ribs -> pelvis -> unbroken tapered tail.
 head=.67 if nt else .76 if ig else .86
 sections=[(0,-length*.635,z*.99,width*(.36 if ig else .34),z*(.24 if ig else .20)),
  (0,-length*.60,z,width*.45,z*.26),
  (0,-length*.535,z*1.04,width*head,z*(.31 if nt else .34 if ig else .36)),
  (0,-length*.44,z*1.06,width*(.87 if ig else .69 if nt else .89),z*(.36 if nt else .46 if ig else .44)),
  (0,-length*.36,z*1.04,width*.66,z*.37),
  (0,-length*.235,z,width*.63,z*.57),
  (0,-length*.10,z*.94,width*.91,z*.67),
  (0,length*.06,z*.92,width,z*.68),
  (0,length*.20,z*.90,width*.89,z*.62),
  (0,length*.31,z*.85,width*.65,z*.45),
  (.006,length*.43,z*.79,width*(.44 if ig else .60),z*(.34 if ig else .48)),
  (.011,length*.59,z*.63,width*(.32 if ig else .65 if not nt else .30),z*(.26 if ig else .50)),
  (.020,length*.77,z*.46,width*(.23 if ig else .53 if not nt else .22),z*(.21 if ig else .43)),
  (.028,length*.97,z*.31,width*(.15 if ig else .32 if not nt else .13),z*.25),
  (.032,length*1.16,z*.23,width*.075,z*.12),
  (.030,length*1.34,z*.19,.0008,.0008)]
 core=reptile_loft(sections,skin,pigment,length);parts=[core];limbs=[]
 joint('head',(0,-length*.24,z),(0,-length*.46,z*1.09))
 tailsections=[sections[i] for i in [9,11,12,13,15]]
 for i in range(4):
  joint('tail'+str(i),tailsections[i][:3],tailsections[i+1][:3],'body' if i==0 else 'tail'+str(i-1))
 for row,y in enumerate([-length*.19,length*.22]):
  for side in [-1,1]:
   n=('front' if row==0 else 'hind')+str(side)
   a=Vector((side*width*.61,y,z*.93));b=Vector((side*width*1.67,y+length*(.075 if row==0 else -.07),z*.62))
   c=Vector((side*width*2.04,y-length*.065,.018 if ig else .011))
   joint(n,tuple(a),tuple(b));joint(n+'Lower',tuple(b),tuple(c),n)
   parts.append(tube('Muscled splayed limb',[a,a.lerp(b,.46),b,b.lerp(c,.52),c],[width*.32,width*(.36 if row else .26),width*.19,width*.14,width*.12],skin,c=pigment,sides=16))
   parts.append(sphere('Flattened palm',tuple(c), (width*.23,width*.29,.010 if ig else .007),skin,c=pigment,segments=16,rings=10))
   limbs.append((n,a,b,c,row,side))
 # Fuse the limb roots into the flank; no cylinder seams under moving shoulders.
 bpy.ops.object.select_all(action='DESELECT')
 for o in parts:o.select_set(True)
 bpy.context.view_layer.objects.active=core;bpy.ops.object.join();o=bpy.context.object
 import bmesh
 bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
 re=o.modifiers.new('Connected reptile anatomy','REMESH');re.mode='VOXEL';re.voxel_size=width/28;re.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=re.name)
 sm=o.modifiers.new('Sculpt contour polish','SMOOTH');sm.factor=.38;sm.iterations=3;bpy.ops.object.modifier_apply(modifier=sm.name)
 base_surface=BVHTree.FromPolygons([v.co for v in o.data.vertices],[list(poly.vertices) for poly in o.data.polygons])
 eye_anchors={}
 for side in [-1,1]:
  target=Vector((side*width*(.70 if ig else .75 if not nt else .65),-length*.469,z*(1.28 if not nt else 1.22)))
  point,normal,index,distance=base_surface.find_nearest(target)
  neighbors=[v.normal.copy()*math.exp(-(v.co-point).length_squared/(width*.09)**2) for v in o.data.vertices if (v.co-point).length<width*.25]
  normal=sum(neighbors,Vector()).normalized() if neighbors else normal
  eye_anchors[side]=(point.copy(),normal.copy())
 # Sculpt the orbit and its supporting bone into the connected surface.
 # Broad skull planes survive; only the socket, brow and nasal bridge change.
 # Freeze positions/normals first: reading recalculated normals while writing
 # adjacent vertices feeds the deformation back into itself and creates spikes.
 rest=[(v.co.copy(),v.normal.copy()) for v in o.data.vertices]
 for vert,(p,normal) in zip(o.data.vertices,rest):
  u=-p.y/length;xx=abs(p.x)/width;zz=p.z/z
  if u<.34:continue
  socket=math.exp(-((u-.473)/.043)**2-((xx-.71)/.19)**2-((zz-1.23)/.19)**2)
  brow=math.exp(-((u-.478)/.065)**4-((xx-.60)/.27)**4-((zz-1.43)/.17)**4)
  bridge=math.exp(-(xx/.34)**4-((u-.553)/.045)**4-((zz-1.34)/.17)**4)
  p-=normal*socket*width*(.025 if nt else .040)
  p.z+=brow*z*(.050 if nt else .092)+bridge*z*.040
  p.x+=(1 if p.x>0 else -1)*brow*width*.028
  vert.co=p
 o.data.update()
 de=o.modifiers.new('Creature silhouette budget','DECIMATE');de.ratio=min(1,6600/max(1,len(o.data.polygons)*2));bpy.ops.object.modifier_apply(modifier=de.name)
 o.data.materials.clear()
 for attr in list(o.data.color_attributes):o.data.color_attributes.remove(attr)
 finish(o,skin,c=pigment,smooth=True)
 groups={n:o.vertex_groups.new(name=n) for n in ['body',*bones.keys()]}
 def segment_distance(p,a,b):
  a=Vector(a);b=Vector(b);d=b-a;t=max(0,min(1,(p-a).dot(d)/max(1e-8,d.length_squared)));return (p-(a+d*t)).length
 for v in o.data.vertices:
  p=o.matrix_world@v.co
  if p.y<-length*.25:
   w=max(0,min(1,(-p.y/length-.25)/.095));weights=[('body',1-w),('head',w)]
  elif p.y>length*.31:
   y=p.y/length;centers=[.43,.69,.87,1.17];rank=sorted([(abs(y-c),i) for i,c in enumerate(centers)])[:2]
   raw=[math.exp(-d*12) for d,i in rank];total=sum(raw);weights=[('tail'+str(i),w/total) for (d,i),w in zip(rank,raw)]
   blend=max(0,min(1,(y-.31)/.12));weights=[(n,w*blend) for n,w in weights]+[('body',1-blend)]
  else:
   nearby=sorted([(segment_distance(p,a,b),n) for n,(a,b,parent) in bones.items() if n.startswith(('front','hind'))])[:2]
   limb=max(0,min(1,(abs(p.x)/width-.66)/.45));limb=limb*limb*(3-2*limb)
   raw=[math.exp(-d/width*8) for d,n in nearby];total=sum(raw)
   weights=[('body',1-limb)]+[(n,limb*w/total) for (d,n),w in zip(nearby,raw)]
  for n,w in weights:
   if w>1e-8:groups[n].add([v.index],w,'REPLACE')
 objects.append(o)
 # Authored pigmentation follows the connected surface, not disconnected beads.
 for loop in o.data.loops:
  p=o.matrix_world@o.data.vertices[loop.vertex_index].co;x,y,zz=p
  belly=max(0,min(1,(z*.82-zz)/(z*.55)))
  n=noise.noise_vector(p/width*4.5);mottle=.88+.12*n.x
  if nt:
   tone=tuple(pigment[k]*(1-belly)+(.62,.135,.035)[k]*belly for k in range(3))
  elif ig:
   band=max(0,sin(y/length*43+sin(x/width*2)*.7))**5
   tone=tuple(c*(1-.42*band)*mottle*(1-belly*.18)+(.39,.38,.18)[k]*belly*.28 for k,c in enumerate(pigment))
  else:
   spots=max(0,min(1,(n.y-.15)*4));band=max(0,sin(y/length*32))**6 if y>length*.40 else 0
   tone=tuple(c*(1-spots*.72-band*.3)*mottle*(1-belly*.35)+(.65,.56,.38)[k]*belly*.35 for k,c in enumerate(pigment))
  o.data.color_attributes['Color'].data[loop.index].color=(*tone,1)
 # Digits lie along the floor; gecko pads and iguana claws have distinct outlines.
 for n,a,b,c,row,side in limbs:
  count=4 if nt and row==0 else 5
  for j in range(count):
   fan=(j-(count-1)/2)/(count-1);long=(1-abs(fan)*.8)*width*(.74 if ig else .53)
   start=c+Vector((side*width*.03,fan*width*.34,0));mid=start+Vector((side*long*.48,fan*width*.37,-.002));tip=start+Vector((side*long,fan*width*.56,-.004))
   bind(tube('Curved digit',[start,mid,tip],[width*.060,width*.044,width*.017],skin,c=pigment,sides=8),n+'Lower')
   if not nt and not ig:
    bind(sphere('Broad toe pad',tip,(width*.073,width*.097,.003),skin,c=(.49,.40,.26),segments=10,rings=6),n+'Lower')
   elif ig:
    bind(tube('Hooked ivory claw',[tip,tip+Vector((side*width*.10,fan*width*.07,-.004))],[width*.021,.00035],skin,c=(.39,.36,.22),sides=6),n+'Lower')
 surface=BVHTree.FromPolygons([v.co for v in o.data.vertices],[list(poly.vertices) for poly in o.data.polygons])
 def project_feature(target,offset=.00035):
  p,normal,index,distance=surface.find_nearest(Vector(target))
  return p+normal*offset
 def nostril_patch(target):
  center,normal,index,distance=surface.find_nearest(Vector(target))
  tangent=normal.cross(Vector((0,0,1)))
  if tangent.length<.01:tangent=normal.cross(Vector((1,0,0)))
  tangent.normalize();bitangent=normal.cross(tangent).normalized();verts=[project_feature(center)]
  for i in range(16):
   a=i*math.tau/16;verts.append(project_feature(center+tangent*cos(a)*width*.029+bitangent*sin(a)*width*.019))
  return mesh('Inset nostril',verts,[(0,i+1,(i+1)%16+1) for i in range(16)],glass,c=(.009,.013,.007),smooth=True)
 for side in [-1,1]:
  anchor,normal=eye_anchors[side];r=width*(.16 if nt or ig else .23)
  def project_orbit(target):
   point,n,index,distance=surface.ray_cast(Vector(target)+normal*r*3,-normal,r*6)
   return point+normal*width*.006 if point is not None else project_feature(target,width*.006)
  p=project_orbit(anchor)
  tangent=normal.cross(Vector((0,0,1))).normalized();bitangent=normal.cross(tangent).normalized()
  orientation=Matrix((tangent,bitangent,normal)).transposed().to_euler()
  globe=sphere('Recessed amber eye',p-normal*r*.20,(r,r*.90,r*.48),glass,c=(.27,.13,.035) if ig else (.36,.21,.045) if not nt else (.020,.027,.022),segments=20,rings=12)
  globe.rotation_euler=orientation;bind(globe,'head')
  # Fit the lids to the sculpt and expose only the shallow corneal cap.
  pts=[tuple(project_orbit(p+tangent*cos(a*math.tau/20)*r*1.02+bitangent*sin(a*math.tau/20)*r*.91)) for a in range(21)]
  bind(tube('Orbital skin rim',pts,[width*.020]*len(pts),skin,c=pigment,sides=8),'head')
  pupil=sphere('Iris pupil',p+normal*r*.275,(r*(.34 if ig else .42 if nt else .32),r*(.34 if ig else .42 if nt else .72),r*.025),glass,c=(.007,.010,.006),segments=20,rings=10)
  pupil.rotation_euler=orientation;bind(pupil,'head')
  bind(nostril_patch((side*width*.30,-length*.568,z*1.17)),'head')
  mouth=[(side*width*.70,-length*.415,z*.88),(side*width*.75,-length*.49,z*.84),(side*width*.43,-length*.59,z*.84),(side*width*.28,-length*.632,z*.86),(0,-length*.642,z*.87)]
  bind(tube('Curved mouth line',[project_feature(p) for p in mouth],[width*.009]*len(mouth),skin,c=(.030,.036,.016) if ig else (.065,.040,.020) if not nt else (.012,.016,.012),sides=6),'head')
  if ig:
   bind(sphere('Large subtympanic cheek scale',(side*width*.745,-length*.401,z*.97),(width*.035,width*.19,width*.18),skin,c=(.36,.37,.17),segments=20,rings=12),'head')
 if ig:
  # A folded throat fan sits below the jaw and blends back to the sternum.
  v=[];f=[];rows=10
  for i in range(rows):
   t=i/(rows-1);y=-length*.46+t*length*.27;bottom=z*.70-sin(pi*t)*z*.63
   for j in range(5):
    u=j/4;v.append((sin(pi*t)*(1-u)*.004,y,bottom*(1-u)+z*.95*u))
  for i in range(rows-1):
   for j in range(4):q=i*5+j;f.extend([(q,q+1,q+6,q+5),(q+5,q+6,q+1,q)])
  bind(mesh('Folded dewlap',v,f,skin,c=(.30,.30,.12),smooth=True),'head')
  # Crest bases follow the back and tail instead of hovering at one height.
  for i in range(32):
   y=-length*.28+i*length*.041
   # Sample the actual fused dorsal surface, including its taper and curvature.
   candidates=[vert for vert in o.data.vertices if abs(vert.co.x-.02)<width*.23 and abs(vert.co.y-y)<length*.025]
   anchor=max(candidates,key=lambda vert:vert.co.z) if candidates else min(o.data.vertices,key=lambda vert:abs(vert.co.y-y)+abs(vert.co.x))
   top=anchor.co.z;spike=.040*max(.08,1-(y/length+.15)/1.25)
   x=anchor.co.x;span=length*.021
   crest=mesh('Swept dorsal spine',[(x-.003,y,top-.004),(x+.003,y,top-.004),(x,y+span*.4,top+spike),(x,y+span,top-.004)],[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],skin,c=(.21,.22,.08),smooth=True)
   # Copy the support's blended tail weights so the crest stays attached while bending.
   for membership in anchor.groups:
    group=crest.vertex_groups.new(name=o.vertex_groups[membership.group].name)
    group.add(list(range(len(crest.data.vertices))),membership.weight,'REPLACE')
   objects.append(crest)

def pose_reptile(p,n,clip,phase,t):
 # Pose channels use bone-local axes; translate the body in world coordinates.
 def move(y=0,z=0):p.location=p.bone.matrix_local.to_3x3().inverted()@Vector((0,y,z))
 if clip in ['idle','walk'] and n=='body':
  p.rotation_euler.y=sin(phase)*(.018 if clip=='walk' else .006)
  move(z=(1-cos(phase*2))*(.002 if clip=='walk' else .0006))
 if clip=='walk':
  if n.startswith(('front','hind')):
   side=-1 if '-1' in n else 1
   stride=phase+(pi if side<0 else 0)+(pi if n.startswith('hind') else 0)
   p.rotation_euler.z=sin(stride)*.14*side
   p.rotation_euler.x=max(0,cos(stride))*(.20 if n.endswith('Lower') else .09)
  if n.startswith('tail'):p.rotation_euler.z=sin(phase-int(n[-1])*.55)*.095
  if n=='head':p.rotation_euler.y=-sin(phase)*.018
 if clip=='idle' and n=='head':p.rotation_euler.x=sin(phase)*.013
 if clip=='attack':
  strike=sin(pi*t)**2
  if n=='head':p.rotation_euler.x=-strike*.15
  if n=='body':move(y=-strike*.035)
  if n.startswith('tail'):p.rotation_euler.z=sin(pi*t)*.055
 if clip=='hit' and n=='body':p.rotation_euler.x=sin(pi*t)*.09
 if clip=='death' and n=='body':p.rotation_euler.z=t*1.42
