// Client-only, deterministic perimeter dressing. The floor's simulation RNG is untouched.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {surfaceMaterial} from './materials.js';
export function planDressing(plan){
 const anchors=[],walls=new Set((plan.walls??[]).map(p=>p.join(',')));
 const obstacles=[...(plan.doors??[]).map(d=>({x:d.x+.5,z:d.z+.5,r:2})),...(plan.props??[]).map(p=>({...p,r:1.3})),...[plan.stairs,plan.shaft].filter(Boolean).map(p=>({x:p.x+.5,z:p.z+.5,r:2.2}))];
 const blocked=(x,z)=>obstacles.some(p=>Math.hypot(x-p.x,z-p.z)<p.r)||anchors.some(p=>Math.hypot(x-p.x,z-p.z)<1.7);
 for(const r of plan.rooms??[]){
  const seed=(r.x*73856093^r.z*19349663^r.w*83492791)>>>0;let count=0;
  const sides=[{x:r.x+.24,z:r.z+r.h*.35,rot:Math.PI/2,wx:r.x-1,wz:Math.floor(r.z+r.h*.35)},{x:r.x+r.w-.24,z:r.z+r.h*.65,rot:-Math.PI/2,wx:r.x+r.w,wz:Math.floor(r.z+r.h*.65)},{x:r.x+r.w*.7,z:r.z+.24,rot:0,wx:Math.floor(r.x+r.w*.7),wz:r.z-1},{x:r.x+r.w*.35,z:r.z+r.h-.24,rot:Math.PI,wx:Math.floor(r.x+r.w*.35),wz:r.z+r.h}];
  // A second candidate on each wall fills furnished rooms without moving their authored props.
  const extra=sides.map((p,i)=>({...p,x:i<2?p.x:r.x+r.w*(i===2?.35:.7),z:i<2?r.z+r.h*(i===0?.7:.3):p.z}));
  for(const p of extra){p.wx=p.rot===Math.PI/2?r.x-1:p.rot===-Math.PI/2?r.x+r.w:Math.floor(p.x);p.wz=p.rot===0?r.z-1:p.rot===Math.PI?r.z+r.h:Math.floor(p.z);}
  const candidates=[...sides,...extra];
  for(let i=0;i<8;i++){
   const p=candidates[(i+seed%8)%8];if(!walls.has(`${p.wx},${p.wz}`)||blocked(p.x,p.z))continue;
   // Recessed/shallow fixtures and low rubble leave the central travel lane clear.
   anchors.push({...p,role:plan.wallTex==='tex_wall_tech'?'service':['archive','stores','crypt','hall'][(seed+count)%4],seed:seed+i});if(++count===3)break;
  }
 }return anchors;
}
export function buildDressing(plan){
 const root=new THREE.Group(),batches=new Map(),temp=new THREE.Object3D(),matrix=new THREE.Matrix4();
 const mats={stone:surfaceMaterial('pbr_masonry',1,1,{color:0x77766c,relief:.45}),wood:surfaceMaterial('pbr_wood',1,1,{color:0x80715e,relief:.3}),iron:new THREE.MeshStandardMaterial({color:0x292d31,metalness:.55,roughness:.72,envMapIntensity:.3}),clay:new THREE.MeshStandardMaterial({color:0x5d4430,roughness:.94}),cloth:new THREE.MeshStandardMaterial({color:0x534732,roughness:1,side:THREE.DoubleSide}),bone:new THREE.MeshStandardMaterial({color:0x938872,roughness:.96})};
 const add=(geo,kind,pos,scale=[1,1,1],rot=[0,0,0],anchor)=>{
  temp.position.set(...pos);temp.rotation.set(...rot);temp.scale.set(...scale);temp.updateMatrix();matrix.copy(temp.matrix);
  if(anchor){const a=new THREE.Matrix4().makeRotationY(anchor.rot);a.setPosition(anchor.x,0,anchor.z);matrix.premultiply(a);}
  if(geo.index){const original=geo;geo=geo.toNonIndexed();original.dispose();}
  geo.applyMatrix4(matrix);if(!batches.has(kind))batches.set(kind,[]);batches.get(kind).push(geo);
 };
 const box=(kind,p,s,a,rot=[0,0,0])=>add(new THREE.BoxGeometry(...s),kind,p,[1,1,1],rot,a);
 const pot=(a,x,z,h,r)=>{
  const points=[[0,0],[r*.63,.01],[r*.85,h*.08],[r,h*.4],[r*.82,h*.72],[r*.42,h*.85],[r*.4,h*.97],[r*.52,h],[r*.52,h*.96],[r*.34,h*.93],[r*.30,h*.78]].map(([x,y])=>new THREE.Vector2(x,y));
  add(new THREE.LatheGeometry(points,20),'clay',[x,0,z],[1,1,1],[0,0,0],a);
  add(new THREE.CylinderGeometry(r*.31,r*.31,.005,20),'iron',[x,h*.77,z],[1,1,1],[0,0,0],a);
 };
 const chain=(a,x,z)=>{for(let j=0;j<15;j++)add(new THREE.TorusGeometry(.038,.009,5,10),'iron',[x,2.8-j*.07,z],[1,1.35,1],[0,j%2?Math.PI/2:0,0],a);};
 for(const a of planDressing(plan)){
  const h=(n)=>Math.sin(a.seed*.017+n*27.13)*.5+.5;
  if(a.role==='archive'){
   for(const y of [.62,1.3,2])box('wood',[0,y,.035],[1.3,.07,.30],a);
   for(const x of [-.52,.52])box('iron',[x,1.31,-.065],[.045,1.55,.045],a);
   for(let i=0;i<15;i++){const level=i%3,x=Math.floor(i/3)*.215-.47;box('cloth',[x,.81+level*.69,.015],[.075+h(i)*.06,.26+h(i+2)*.07,.20],a,[0,0,(h(i+3)-.5)*.12]);box('bone',[x,.80+level*.69,.13],[.075,.015,.009],a);}
   pot(a,.38,.14,.53,.15);chain(a,-.72,-.05);
  }else if(a.role==='stores'){
   pot(a,-.38,.03,.69,.23);pot(a,.12,.06,.40,.17);pot(a,.46,.04,.51,.14);
   for(let i=0;i<3;i++)add(new THREE.SphereGeometry(1,14,10),'cloth',[-.62+i*.23,.14,.15],[.18,.17,.13],[0,h(i),0],a);
   for(let i=0;i<4;i++)box('wood',[(i-1.5)*.16,1.4,-.1],[.13,1.0+h(i)*.3,.04],a,[0,0,(h(i+7)-.5)*.22]);
   box('iron',[0,1.34,-.06],[.9,.038,.04],a);
  }else if(a.role==='crypt'){
   box('stone',[0,.50,-.06],[1.2,.13,.35],a);box('stone',[0,.12,-.11],[1.1,.2,.22],a);
   for(let i=0;i<14;i++){
    add(new THREE.CylinderGeometry(.022,.017,.22+h(i)*.14,7),'bone',[(h(i+1)-.5),.59,.05+(h(i+2)-.5)*.12],[1,1,1],[Math.PI/2,0,h(i+3)*3],a);
   }
   for(const x of [-.4,.0,.35]){add(new THREE.SphereGeometry(1,16,10),'bone',[x,.64,.06],[.075,.075,.085],[0,h(x)*3,0],a);for(const s of [-1,1])add(new THREE.SphereGeometry(.019,8,6),'iron',[x+s*.026,.66,.13],[1,1,.4],[0,0,0],a);}
   chain(a,-.6,.015);chain(a,.6,.015);
  }else if(a.role==='service'){
   box('iron',[0,1.4,-.07],[1.2,.85,.16],a);
   for(let i=0;i<7;i++){box('iron',[(i-3)*.15,1.9,.005],[.075,.16,.12],a);box('stone',[(i-3)*.15,1.37,.025],[.085,.53,.025],a);}
   for(let i=0;i<4;i++)add(new THREE.CylinderGeometry(.018,.018,2.5,8),'iron',[-.65-i*.055,1.5,-.08],[1,1,1],[0,0,0],a);
   box('iron',[0,.18,-.05],[1.15,.16,.30],a);
  }else{
   // Frayed wall hanging, with actual folded cloth geometry and a forged rail.
   const v=[],uv=[],idx=[],rows=18,cols=10;
   for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){const edge=y===rows?(Math.sin(x*13.6)*.055):0;v.push((x/cols-.5)*.68,2.57-y/rows*1.22+edge,.015+Math.sin(x/cols*18+y*.2)*.033);uv.push(x/cols,y/rows);}
   for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const n=y*(cols+1)+x;idx.push(n,n+1,n+cols+1,n+1,n+cols+2,n+cols+1);}
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();add(geo,'cloth',[0,0,0],[1,1,1],[0,0,0],a);
   box('iron',[0,2.62,.02],[.85,.045,.05],a);box('cloth',[0,1.96,.064],[.03,.74,.008],a);box('cloth',[0,2.15,.065],[.32,.025,.008],a);
   pot(a,.38,.02,.36,.14);
  }
  // Small chips/planks at the wall base, never a pile in the room's travel lane.
  for(let i=0;i<7;i++)add(new THREE.IcosahedronGeometry(.1,0),'stone',[(h(i+20)-.5)*1.3,.025+h(i+25)*.023,h(i+30)*.20],[.4+h(i+4),.22+h(i+5)*.22,.5+h(i+6)],[0,h(i+1)*6,h(i+2)],a);
  if(a.role==='stores'||a.role==='archive')for(let i=0;i<3;i++)box('wood',[(h(i+60)-.5)*.8,.025,.19],[.38+h(i)*.2,.025,.055],a,[0,h(i+70),.05]);
 }
 for(const [kind,geos] of batches){
  // A single batch per finish, no per-prop animation or point-light overhead.
  const merged=mergeGeometries(geos,false);for(const geo of geos)geo.dispose();if(!merged)continue;merged.computeBoundingSphere();const mesh=new THREE.Mesh(merged,mats[kind]);mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
 }
 for(const [kind,mat] of Object.entries(mats))if(!batches.has(kind))mat.dispose();
 root.userData.dressingCount=planDressing(plan).length;return root;
}
