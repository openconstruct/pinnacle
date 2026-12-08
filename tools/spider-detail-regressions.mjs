import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const T=await import('three'),{loadRig}=await import('./load-rig.mjs');
const {scene,animations}=await loadRig('mesh_foe_spider'),meshes=[];scene.traverse(m=>{if(m.isSkinnedMesh)meshes.push(m)});scene.updateMatrixWorld(true);
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
const point=(m,i)=>{const p=new T.Vector3();m.getVertexPosition(i,p);return p.applyMatrix4(m.matrixWorld);};
const bounds=()=>{const b=new T.Box3();for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i++)b.expandByPoint(point(m,i));return b;};
const rest=bounds(),mix=new T.AnimationMixer(scene);function action(name){mix.stopAllAction();const c=animations.find(c=>c.name===name),a=mix.clipAction(c).setLoop(T.LoopOnce,1);a.clampWhenFinished=true;return u=>{a.reset().play();mix.setTime(c.duration*u);scene.updateMatrixWorld(true);};}
const feet=meshes[0].skeleton.bones.filter(b=>b.name.endsWith('Foot'));
check('spider keeps its footprint, finite normalized skin and five clips within two materials/<15K triangles',()=>{
 assert.equal(meshes[0].skeleton.bones.length,31);assert.equal(feet.length,8);assert.equal(new Set(meshes.map(m=>m.material)).size,2);assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);assert.ok(Math.abs(rest.getSize(new T.Vector3()).x-.6256)<.001);assert.ok(meshes.reduce((n,m)=>n+m.geometry.index.count/3,0)<15000);
 for(const m of meshes){const p=m.geometry.attributes.position,n=m.geometry.attributes.normal,w=m.geometry.attributes.skinWeight;for(let i=0;i<p.count;i++){assert.ok([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)].every(Number.isFinite));let sum=0;for(let k=0;k<4;k++){const v=w.getComponent(i,k);assert.ok(v>=0&&Number.isFinite(v));sum+=v;}assert.ok(Math.abs(sum-1)<1e-4);}}
});
check('carapace, soft abdomen, eyes and fangs retain different physical surface finishes',()=>{
 const shell=meshes.find(m=>m.material.userData.spiderSkin),detail=meshes.find(m=>m.material.userData.spiderDetail);assert.ok(shell&&detail);
 const values=m=>new Set(Array.from({length:m.geometry.attributes.uv.count},(_,i)=>Math.round(m.geometry.attributes.uv.getX(i)*100)));
 for(const r of [47,56,59,79])assert.ok(values(shell).has(r));for(const r of [20,34,45,63,93])assert.ok(values(detail).has(r));
 assert.ok(shell.geometry.attributes.color&&detail.geometry.attributes.color);
});
check('eight separate fitted eye caps follow the prosoma joint',()=>{
 const m=meshes.find(m=>m.material.userData.spiderDetail),g=m.geometry,uv=g.attributes.uv,j=g.attributes.skinIndex,w=g.attributes.skinWeight,parents=new Map(),head=m.skeleton.bones.findIndex(b=>b.name==='head');
 const key=i=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)].map(v=>Math.round(v*1e6)).join(',');
 const find=k=>parents.get(k)===k?k:(parents.set(k,find(parents.get(k))),parents.get(k));
 for(let i=0;i<uv.count;i++)if(Math.abs(uv.getX(i)-.20)<.001){parents.set(key(i),key(i));assert.equal(j.getX(i),head);assert.ok(w.getX(i)>.99);}
 for(let i=0;i<g.index.count;i+=3){const ids=[0,1,2].map(k=>g.index.getX(i+k));if(ids.some(j=>Math.abs(uv.getX(j)-.20)>.001))continue;const root=find(key(ids[0]));for(const j of ids.slice(1))parents.set(find(key(j)),root);}
 assert.equal(new Set([...parents.keys()].map(find)).size,8);
});
check('walk alternates planted support feet and lifted steps without penetrating the floor',()=>{
 const sample=action('walk'),verts=new Map(feet.map(b=>[b.name,[]]));
 for(const m of meshes){const j=m.geometry.attributes.skinIndex,w=m.geometry.attributes.skinWeight;for(let i=0;i<j.count;i++){const name=m.skeleton.bones[j.getX(i)]?.name;if(verts.has(name)&&w.getX(i)>.99)verts.get(name).push([m,i]);}}
 let lifted=false;for(let k=0;k<=16;k++){sample(k/16);assert.ok(bounds().min.y>=-.001);let support=0;for(const list of verts.values()){const low=Math.min(...list.map(([m,i])=>point(m,i).y));if(low<.003)support++;if(low>.01)lifted=true;}assert.ok(support>=4,'needs at least four planted feet');}
 assert.ok(lifted);sample(.125);const feetForward=feet.map(b=>b.getWorldPosition(new T.Vector3()).z);sample(.625);assert.ok(feet.some((b,i)=>Math.abs(b.getWorldPosition(new T.Vector3()).z-feetForward[i])>.015));
});
check('attack reaches with the front pair, closes both fangs and keeps six support feet planted',()=>{
 const sample=action('attack');sample(0);const old=new Map(feet.map(b=>[b.name,b.getWorldPosition(new T.Vector3())])),fangs=['fangL','fangR'].map(n=>scene.getObjectByName(n)),q=fangs.map(b=>b.quaternion.clone());sample(.5);
 for(const b of feet){const p=b.getWorldPosition(new T.Vector3()),start=old.get(b.name);if(b.name.startsWith('leg0'))assert.ok(p.y>start.y+.02&&p.z<start.z-.02);else{assert.ok(Math.abs(p.x-start.x)<.0005&&Math.abs(p.z-start.z)<.0005);assert.ok(Math.abs(p.y-start.y)<.002);}}
 fangs.forEach((b,i)=>assert.ok(b.quaternion.angleTo(q[i])>.3));sample(1);fangs.forEach((b,i)=>assert.ok(b.quaternion.angleTo(q[i])<1e-5));for(const b of feet)assert.ok(b.getWorldPosition(new T.Vector3()).distanceTo(old.get(b.name))<1e-5);
});
check('death curls all legs inward, keeps the deformed corpse grounded and holds its last pose',()=>{
 const sample=action('death');for(let k=0;k<=8;k++){sample(k/8);assert.ok(bounds().min.y>=-.001&&bounds().min.y<.004);}sample(1);const b=bounds();assert.ok(b.getSize(new T.Vector3()).x<rest.getSize(new T.Vector3()).x*.7);assert.ok(b.getSize(new T.Vector3()).y<rest.getSize(new T.Vector3()).y*1.05,'corpse knees must fold flat');sample(1.2);assert.ok(bounds().min.distanceTo(b.min)<1e-5);
});
console.log(count+' spider detail regressions passed');
