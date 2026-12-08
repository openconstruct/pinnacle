import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const T=await import('three'),{loadRig}=await import('./load-rig.mjs');
const {scene,animations}=await loadRig('mesh_foe_giantbeetle'),meshes=[];
scene.traverse(m=>{if(m.isSkinnedMesh)meshes.push(m)});scene.updateMatrixWorld(true);
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
const point=(m,i)=>{const p=new T.Vector3();m.getVertexPosition(i,p);return p.applyMatrix4(m.matrixWorld);};
const bounds=()=>{const b=new T.Box3();for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i++)b.expandByPoint(point(m,i));return b;};
const rest=bounds(),mix=new T.AnimationMixer(scene);
function action(name){mix.stopAllAction();const c=animations.find(c=>c.name===name),a=mix.clipAction(c).setLoop(T.LoopOnce,1);a.clampWhenFinished=true;return u=>{a.reset().play();mix.setTime(c.duration*u);scene.updateMatrixWorld(true);};}
const feet=meshes[0].skeleton.bones.filter(b=>b.name.endsWith('Foot'));
const shell=meshes.find(m=>m.material.userData.beetleSkin),detail=meshes.find(m=>m.material.userData.beetleDetail);
check('beetle retains its footprint, finite normalized skin, six feet and five clips in two finishes/<15K triangles',()=>{
 assert.equal(meshes[0].skeleton.bones.length,28);assert.equal(feet.length,6);assert.equal(new Set(meshes.map(m=>m.material)).size,2);
 assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);
 const size=rest.getSize(new T.Vector3());assert.ok(Math.abs(Math.max(size.x,size.z)-1.2413)<.001);assert.ok(meshes.reduce((n,m)=>n+m.geometry.index.count/3,0)<15000);
 for(const m of meshes){const p=m.geometry.attributes.position,n=m.geometry.attributes.normal,w=m.geometry.attributes.skinWeight;for(let i=0;i<p.count;i++){assert.ok([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)].every(Number.isFinite));let sum=0;for(let k=0;k<4;k++){const v=w.getComponent(i,k);assert.ok(v>=0&&Number.isFinite(v));sum+=v;}assert.ok(Math.abs(sum-1)<1e-4);}}
});
check('wing covers, head, pronotum, wet eyes, cutting jaws and setae keep their packed physical finishes',()=>{
 assert.ok(shell&&detail);const values=m=>new Set(Array.from({length:m.geometry.attributes.uv.count},(_,i)=>Math.round(m.geometry.attributes.uv.getX(i)*100)));
 for(const r of [48,55,58,79])assert.ok(values(shell).has(r));for(const r of [25,39,42,69,92])assert.ok(values(detail).has(r));assert.ok(shell.geometry.attributes.color&&detail.geometry.attributes.color);
});
check('two separate compound-eye caps follow the head and remain within its silhouette',()=>{
 const m=detail,g=m.geometry,uv=g.attributes.uv,j=g.attributes.skinIndex,w=g.attributes.skinWeight,parents=new Map(),head=m.skeleton.bones.findIndex(b=>b.name==='head'),eyes=new T.Box3(),cranium=new T.Box3();
 const key=i=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)].map(v=>Math.round(v*1e6)).join(',');
 const find=k=>parents.get(k)===k?k:(parents.set(k,find(parents.get(k))),parents.get(k));
 for(let i=0;i<uv.count;i++)if(Math.abs(uv.getX(i)-.25)<.001){parents.set(key(i),key(i));assert.equal(j.getX(i),head);assert.ok(w.getX(i)>.99);eyes.expandByPoint(point(m,i));}
 for(let i=0;i<g.index.count;i+=3){const ids=[0,1,2].map(k=>g.index.getX(i+k));if(ids.some(j=>Math.abs(uv.getX(j)-.25)>.001))continue;const root=find(key(ids[0]));for(const j of ids.slice(1))parents.set(find(key(j)),root);}
 assert.equal(new Set([...parents.keys()].map(find)).size,2);
 const sg=shell.geometry;for(let i=0;i<sg.attributes.position.count;i++)if(shell.skeleton.bones[sg.attributes.skinIndex.getX(i)]?.name==='head')cranium.expandByPoint(point(shell,i));
 assert.ok(eyes.min.z>cranium.min.z&&eyes.max.z<cranium.max.z);assert.ok(eyes.max.y<cranium.max.y+.01);
 // Closed head loft must light and fit features against its outward surface.
 const center=cranium.getCenter(new T.Vector3());let outward=0,total=0;
 for(let i=0;i<sg.attributes.position.count;i++)if(Math.abs(sg.attributes.uv.getX(i)-.58)<.001&&shell.skeleton.bones[sg.attributes.skinIndex.getX(i)]?.name==='head'){
  const index=sg.attributes.skinIndex.getX(i),s=shell.skeleton;
  const skinMatrix=new T.Matrix4().multiplyMatrices(s.bones[index].matrixWorld,s.boneInverses[index]);
  skinMatrix.premultiply(shell.bindMatrixInverse).multiply(shell.bindMatrix).premultiply(shell.matrixWorld);
  const n=new T.Vector3().fromBufferAttribute(sg.attributes.normal,i).transformDirection(skinMatrix);
  if(n.dot(point(shell,i).sub(center))>0)outward++;total++;
 }
 assert.ok(outward/total>.98,'head normals must face outwards');
});
function tip(m,rough,bone,axis){let best=-1,low=Infinity;const g=m.geometry,j=g.attributes.skinIndex,w=g.attributes.skinWeight,uv=g.attributes.uv;for(let i=0;i<uv.count;i++){if(Math.abs(uv.getX(i)-rough)>.001||w.getX(i)<.99||m.skeleton.bones[j.getX(i)]?.name!==bone)continue;const v=point(m,i)[axis];if(v<low){low=v;best=i;}}assert.ok(best>=0);return best;}
const jaws=['L','R'].map(side=>tip(detail,.39,'mandible'+side,'z'));
check('both exported jaw tips close toward the midline, strike forward and recover after attack',()=>{
 const sample=action('attack');sample(0);const start=jaws.map(i=>point(detail,i)),gap=start[0].distanceTo(start[1]);sample(.5);const strike=jaws.map(i=>point(detail,i));assert.ok(strike[0].distanceTo(strike[1])<gap*.20);strike.forEach((p,i)=>assert.ok(p.z<start[i].z-.015));sample(1);jaws.forEach((j,i)=>assert.ok(point(detail,j).distanceTo(start[i])<1e-5));
});
check('elbowed antennae have independent scape/distal motion and recover after attack',()=>{
 const names=['antennaL','antennaLTip','antennaR','antennaRTip'],bones=names.map(n=>scene.getObjectByName(n));
 const sample=action('idle');sample(0);const q=bones.map(b=>b.quaternion.clone().normalize());sample(.5);bones.forEach((b,i)=>assert.ok(b.quaternion.clone().normalize().angleTo(q[i])>.04));assert.ok(bones[0].quaternion.clone().normalize().angleTo(bones[1].quaternion.clone().normalize())>.01);
 const attack=action('attack');attack(0);const rest=bones.map(b=>b.quaternion.clone().normalize());attack(.5);bones.forEach((b,i)=>assert.ok(b.quaternion.clone().normalize().angleTo(rest[i])>.15));attack(1);bones.forEach((b,i)=>assert.ok(b.quaternion.clone().normalize().angleTo(rest[i])<1e-5));
});
check('tripod gait lifts alternating feet with three supports; attack plants all six feet',()=>{
 const verts=new Map(feet.map(b=>[b.name,[]]));for(const m of meshes){const j=m.geometry.attributes.skinIndex,w=m.geometry.attributes.skinWeight;for(let i=0;i<j.count;i++){const name=m.skeleton.bones[j.getX(i)]?.name;if(verts.has(name)&&w.getX(i)>.99)verts.get(name).push([m,i]);}}
 const sample=action('walk');let lifted=false;for(let k=0;k<=16;k++){sample(k/16);assert.ok(bounds().min.y>=-.001);let support=0;for(const list of verts.values()){const low=Math.min(...list.map(([m,i])=>point(m,i).y));if(low<.003)support++;if(low>.01)lifted=true;}assert.ok(support>=3);}assert.ok(lifted);
 sample(.125);const old=feet.map(b=>b.getWorldPosition(new T.Vector3()));sample(.625);assert.ok(feet.every((b,i)=>Math.abs(b.getWorldPosition(new T.Vector3()).z-old[i].z)>.015));
 const attack=action('attack');attack(0);const start=feet.map(b=>b.getWorldPosition(new T.Vector3()));for(let k=1;k<=8;k++){attack(k/8);assert.ok(bounds().min.y>=-.001);feet.forEach((b,i)=>{const p=b.getWorldPosition(new T.Vector3());assert.ok(Math.abs(p.x-start[i].x)<.0005&&Math.abs(p.z-start[i].z)<.0005);assert.ok(Math.abs(p.y-start[i].y)<.002);});}
});
check('death folds the legs and antennae inward, stays grounded and holds its final pose',()=>{
 const sample=action('death');for(let k=0;k<=8;k++){sample(k/8);assert.ok(bounds().min.y>=-.001&&bounds().min.y<.004);}sample(1);const b=bounds(),size=b.getSize(new T.Vector3()),before=rest.getSize(new T.Vector3());assert.ok(size.x<before.x*.75);assert.ok(size.y<before.y*.8);sample(1.2);assert.ok(bounds().min.distanceTo(b.min)<1e-5&&bounds().max.distanceTo(b.max)<1e-5);
});
check('paired wing covers are closed surfaces with a real central seam and separate rigid hinges',()=>{
 action('attack')(0);
 const g=shell.geometry,uv=g.attributes.uv,j=g.attributes.skinIndex;
 for(const name of ['elytraL','elytraR']){
  const edges=new Map(),box=new T.Box3();let triangles=0;
  const belongs=i=>Math.abs(uv.getX(i)-.48)<.001&&shell.skeleton.bones[j.getX(i)]?.name===name;
  const key=i=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)].map(v=>Math.round(v*1e6)).join(',');
  for(let i=0;i<g.index.count;i+=3){const ids=[0,1,2].map(k=>g.index.getX(i+k));if(!ids.every(belongs))continue;triangles++;
   for(const i of ids)box.expandByPoint(point(shell,i));
   for(let k=0;k<3;k++){const e=[key(ids[k]),key(ids[(k+1)%3])].sort().join('|');edges.set(e,(edges.get(e)??0)+1);}
  }
  assert.ok(triangles>1000);assert.ok([...edges.values()].every(n=>n===2),'cover must have no open or nonmanifold edges');
  assert.ok(box.min.x>.001||box.max.x<-.001,'cover must not fill the central seam');assert.ok(box.getSize(new T.Vector3()).y>.13);
  assert.equal(scene.getObjectByName(name).parent.name,'body');
 }
});
console.log(count+' beetle detail regressions passed');
