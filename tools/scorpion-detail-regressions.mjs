import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const T=await import('three'),{loadRig}=await import('./load-rig.mjs');
const {scene,animations}=await loadRig('mesh_foe_scorpion'),meshes=[];
scene.traverse(m=>{if(m.isSkinnedMesh)meshes.push(m)});scene.updateMatrixWorld(true);
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
const point=(m,i)=>{const p=new T.Vector3();m.getVertexPosition(i,p);return p.applyMatrix4(m.matrixWorld);};
const bounds=()=>{const b=new T.Box3();for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i++)b.expandByPoint(point(m,i));return b;};
const rest=bounds(),mix=new T.AnimationMixer(scene);
function action(name){mix.stopAllAction();const c=animations.find(c=>c.name===name),a=mix.clipAction(c).setLoop(T.LoopOnce,1);a.clampWhenFinished=true;return u=>{a.reset().play();mix.setTime(c.duration*u);scene.updateMatrixWorld(true);};}
const feet=meshes[0].skeleton.bones.filter(b=>b.name.endsWith('Foot'));
const shell=meshes.find(m=>m.material.userData.scorpionSkin),detail=meshes.find(m=>m.material.userData.scorpionDetail);
check('scorpion preserves its footprint, finite normalized skin and five clips within two materials/<15K triangles',()=>{
 assert.equal(meshes[0].skeleton.bones.length,39);assert.equal(feet.length,8);assert.equal(new Set(meshes.map(m=>m.material)).size,2);
 assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);
 const size=rest.getSize(new T.Vector3());assert.ok(Math.abs(Math.max(size.x,size.z)-.6075)<.001);assert.ok(meshes.reduce((n,m)=>n+m.geometry.index.count/3,0)<15000);
 for(const m of meshes){const p=m.geometry.attributes.position,n=m.geometry.attributes.normal,w=m.geometry.attributes.skinWeight;for(let i=0;i<p.count;i++){assert.ok([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)].every(Number.isFinite));let sum=0;for(let k=0;k<4;k++){const v=w.getComponent(i,k);assert.ok(v>=0&&Number.isFinite(v));sum+=v;}assert.ok(Math.abs(sum-1)<1e-4);}}
});
check('armour, pincers, eyes, stinger and joint membranes retain distinct packed finishes',()=>{
 assert.ok(shell&&detail);const values=m=>new Set(Array.from({length:m.geometry.attributes.uv.count},(_,i)=>Math.round(m.geometry.attributes.uv.getX(i)*100)));
 for(const r of [53,58,59,60,78])assert.ok(values(shell).has(r));for(const r of [20,32,43,82,92])assert.ok(values(detail).has(r));assert.ok(shell.geometry.attributes.color&&detail.geometry.attributes.color);
});
// Pick immutable exported tip vertices by their finish and rigid joint binding.
function tip(m,rough,bone,axis){let best=-1,low=Infinity;const g=m.geometry,j=g.attributes.skinIndex,w=g.attributes.skinWeight,uv=g.attributes.uv;for(let i=0;i<uv.count;i++){if(Math.abs(uv.getX(i)-rough)>.001||w.getX(i)<.99||bone&&m.skeleton.bones[j.getX(i)]?.name!==bone)continue;const v=point(m,i)[axis];if(v<low){low=v;best=i;}}assert.ok(best>=0);return best;}
const claws=['L','R'].map(side=>[tip(shell,.51,'pincer'+side+'Hand','z'),tip(shell,.51,'pincer'+side+'Finger','z')]);
const stinger=tip(detail,.32,null,'y');
check('both articulated pincers close their exported fingers and recover after attack',()=>{
 const sample=action('attack'),gap=ids=>point(shell,ids[0]).distanceTo(point(shell,ids[1]));sample(0);const start=claws.map(gap);sample(.5);claws.forEach((ids,i)=>assert.ok(gap(ids)<start[i]*.5));sample(1);claws.forEach((ids,i)=>assert.ok(Math.abs(gap(ids)-start[i])<1e-5));
});
check('jointed stinger strikes forward and down, then returns to its rest position',()=>{
 const sample=action('attack');sample(0);const start=point(detail,stinger);sample(.5);const strike=point(detail,stinger);assert.ok(strike.z<start.z-.06);assert.ok(strike.y<start.y-.06);sample(1);assert.ok(point(detail,stinger).distanceTo(start)<1e-5);
});
check('walk lifts alternating feet with four supports, and attack plants all eight feet',()=>{
 const verts=new Map(feet.map(b=>[b.name,[]]));for(const m of meshes){const j=m.geometry.attributes.skinIndex,w=m.geometry.attributes.skinWeight;for(let i=0;i<j.count;i++){const name=m.skeleton.bones[j.getX(i)]?.name;if(verts.has(name)&&w.getX(i)>.99)verts.get(name).push([m,i]);}}
 const sample=action('walk');let lifted=false;for(let k=0;k<=16;k++){sample(k/16);assert.ok(bounds().min.y>=-.001);let support=0;for(const list of verts.values()){const low=Math.min(...list.map(([m,i])=>point(m,i).y));if(low<.003)support++;if(low>.01)lifted=true;}assert.ok(support>=4);}assert.ok(lifted);
 const attack=action('attack');attack(0);const start=feet.map(b=>b.getWorldPosition(new T.Vector3()));for(let k=1;k<=8;k++){attack(k/8);assert.ok(bounds().min.y>=-.001);feet.forEach((b,i)=>{const p=b.getWorldPosition(new T.Vector3());assert.ok(Math.abs(p.x-start[i].x)<.0005&&Math.abs(p.z-start[i].z)<.0005);assert.ok(Math.abs(p.y-start[i].y)<.002);});}
});
check('death lowers the tail, folds the legs flat, stays grounded and holds its final pose',()=>{
 const sample=action('death');for(let k=0;k<=8;k++){sample(k/8);assert.ok(bounds().min.y>=-.001&&bounds().min.y<.004);}sample(1);const b=bounds(),size=b.getSize(new T.Vector3()),before=rest.getSize(new T.Vector3());assert.ok(size.x<before.x*.7);assert.ok(size.y<before.y*.8);sample(1.2);assert.ok(bounds().min.distanceTo(b.min)<1e-5&&bounds().max.distanceTo(b.max)<1e-5);
});
console.log(count+' scorpion detail regressions passed');
