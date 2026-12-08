import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const T=await import('three'),{loadRig}=await import('./load-rig.mjs');
const {scene,animations}=await loadRig('mesh_foe_bat'),meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});scene.updateMatrixWorld(true);
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
const box=()=>{const b=new T.Box3();for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i++){const v=new T.Vector3();m.getVertexPosition(i,v);b.expandByPoint(v.applyMatrix4(m.matrixWorld));}return b;};
const rest=box(),mixer=new T.AnimationMixer(scene);
function action(name){mixer.stopAllAction();const clip=animations.find(c=>c.name===name),a=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1);a.clampWhenFinished=true;a.play();return u=>{a.reset().play();mixer.setTime(clip.duration*u);scene.updateMatrixWorld(true);};}
check('bat retains its wing footprint, finite normalized skin, five clips and a two-material/<15K budget',()=>{
 assert.equal(meshes[0].skeleton.bones.length,11);assert.equal(new Set(meshes.map(m=>m.material)).size,2);assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);
 assert.ok(Math.abs(rest.getSize(new T.Vector3()).x-.7017)<.001);assert.ok(meshes.reduce((n,m)=>n+m.geometry.index.count/3,0)<15000);
 for(const m of meshes){const p=m.geometry.attributes.position,w=m.geometry.attributes.skinWeight,n=m.geometry.attributes.normal;for(let i=0;i<p.count;i++){
  assert.ok([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)].every(Number.isFinite));let total=0;for(let k=0;k<4;k++){const v=w.getComponent(i,k);assert.ok(v>=0&&Number.isFinite(v));total+=v;}assert.ok(Math.abs(total-1)<1e-4);
 }}
});
check('wing membranes blend across the arm chain and carry separate skin/eye roughness',()=>{
 const coat=meshes.find(m=>m.material.userData.batCoat);assert.ok(coat);
 const detail=meshes.find(m=>m.material.userData.batMembrane);assert.ok(detail);let skin=0,blended=0;const rough=new Set(),uv=detail.geometry.attributes.uv,w=detail.geometry.attributes.skinWeight;
 for(let i=0;i<uv.count;i++){rough.add(Math.round(uv.getX(i)*100));assert.ok(uv.getX(i)>=.23&&uv.getX(i)<=.9);if(uv.getY(i)>2){skin++;let weights=0;for(let k=0;k<4;k++)if(w.getComponent(i,k)>.01)weights++;if(weights>1)blended++;}}
 assert.ok(skin>1000&&blended>100);for(const r of [24,48,80,81])assert.ok(rough.has(r));
});
check('both arm webs cover the armpit gap with real membrane geometry',()=>{
 const m=meshes.find(m=>m.material.userData.batMembrane),g=m.geometry,uv=g.attributes.uv;
 for(const side of [-1,1]){const ray=new T.Ray(new T.Vector3(side*.097,1,-.021),new T.Vector3(0,-1,0));let covered=false;
  for(let i=0;i<g.index.count;i+=3){const ids=[0,1,2].map(k=>g.index.getX(i+k));if(ids.some(j=>uv.getY(j)<2))continue;
   const points=ids.map(j=>{const p=new T.Vector3();m.getVertexPosition(j,p);return p.applyMatrix4(m.matrixWorld);});
   if(ray.intersectTriangle(...points,false,new T.Vector3())){covered=true;break;}}
  assert.ok(covered,'uncovered arm web on side '+side);
 }
});
check('flight mirrors left/right strokes, flexes elbow/hand and holds torso level',()=>{
 const sample=action('walk'),ys=[],quats=[];let torsoMin=Infinity,torsoMax=-Infinity;
 for(let i=0;i<=16;i++){sample(i/16);const l=scene.getObjectByName('wingLHand').getWorldPosition(new T.Vector3()),r=scene.getObjectByName('wingRHand').getWorldPosition(new T.Vector3());assert.ok(Math.abs(l.y-r.y)<1e-5);assert.ok(Math.abs(l.x+r.x)<1e-5);ys.push(r.y);quats.push(scene.getObjectByName('wingRLower').quaternion.clone());const y=scene.getObjectByName('body').getWorldPosition(new T.Vector3()).y;torsoMin=Math.min(y,torsoMin);torsoMax=Math.max(y,torsoMax);}
 assert.ok(Math.max(...ys)-Math.min(...ys)>.12);assert.ok(quats.some(q=>q.angleTo(quats[0])>.15));assert.ok(torsoMax-torsoMin<.005);
});
check('bite opens the mandible, reaches forward and returns to the authored rest pose',()=>{
 const sample=action('attack');sample(0);const jaw=scene.getObjectByName('jaw'),q=jaw.quaternion.clone(),start=jaw.getWorldPosition(new T.Vector3());sample(.5);assert.ok(jaw.quaternion.angleTo(q)>.4);assert.ok(jaw.getWorldPosition(new T.Vector3()).z<start.z-.02);sample(1);assert.ok(jaw.quaternion.angleTo(q)<1e-5);assert.ok(jaw.getWorldPosition(new T.Vector3()).distanceTo(start)<1e-5);
});
check('death folds the wings and keeps the real deformed mesh on the floor',()=>{
 const sample=action('death');for(let i=0;i<=8;i++){sample(i/8);const b=box();assert.ok(b.min.y>=-.001&&b.min.y<.004,'ground '+b.min.y);}
 sample(1);const end=box();assert.ok(end.getSize(new T.Vector3()).x<rest.getSize(new T.Vector3()).x*.9);sample(1.2);assert.ok(box().min.distanceTo(end.min)<1e-5);
});
console.log(count+' bat detail regressions passed');
