import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');const {loadRig}=await import('./load-rig.mjs');
const refs={rat:JSON.parse(await fs.readFile(new URL('../art/source/references/rodent-dimensions.json',import.meta.url)))};
for(const kind of ['rat']){
 const {scene,animations}=await loadRig('mesh_foe_'+kind),meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
 assert.equal(meshes[0].skeleton.bones.length,15);assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);
 const mats=new Set(meshes.map(o=>o.material));assert.equal(mats.size,2);let triangles=0,blended=0;
 for(const m of meshes){triangles+=m.geometry.index.count/3;const w=m.geometry.attributes.skinWeight;
  for(let i=0;i<w.count;i++){let sum=0,n=0;for(let k=0;k<4;k++){const weight=w.getComponent(i,k);assert.ok(Number.isFinite(weight)&&weight>=0);sum+=weight;if(weight>.01)n++;}assert.ok(Math.abs(sum-1)<1e-4);if(n>1)blended++;}
 }
 assert.ok(triangles<14000);assert.ok(blended>800,'connected body blends through limb roots and joints');
 scene.updateMatrixWorld(true);
 function bounds(){const b=new THREE.Box3();for(const m of meshes)for(let i=0;i<m.geometry.attributes.position.count;i++){const p=new THREE.Vector3();m.getVertexPosition(i,p);assert.ok(p.toArray().every(Number.isFinite));b.expandByPoint(p.applyMatrix4(m.matrixWorld));}return b;}
 const size=bounds().getSize(new THREE.Vector3());for(const [axis,key] of [['x','width'],['y','height'],['z','depth']])assert.ok(Math.abs(size[axis]-refs[kind][key])<.001,kind+' retains '+key);
 console.log('PASS '+kind+' connected skin, normalized weights, exact dimensions, 15 joints and two-finish budget');
 const coat=[...mats].find(m=>m.name.startsWith('creature_fur_'));assert.equal(coat.userData.rodentCoat,true);
 const features=meshes.find(m=>m.material.name.startsWith('creature_anatomical_mammal_detail')),uv=features.geometry.attributes.uv,rough=new Set();
 for(let i=0;i<uv.count;i++){const u=uv.getX(i);assert.ok(u>=.22&&u<=.93,'packed roughness stays physical');rough.add(Math.round(u*100));}
 for(const r of [23,46,81,92])assert.ok(rough.has(r),'wet eye/nose and matte skin/whisker values survive export');
 assert.equal(features.material.userData.rodentSkin,true);let tailVertices=0;for(let i=0;i<uv.count;i++){const v=uv.getY(i);assert.ok(Math.abs(v-1)<1e-5||(v>=-2.00001&&v<=-0.99999),'skin/tail arc packing');if(v<0)tailVertices++;}assert.ok(tailVertices>600,'annular skin follows a smoothly sampled tail');
 console.log('PASS '+kind+' wet eyes/nose, matte digits and tail arc survive two-material export');
 const mixer=new THREE.AnimationMixer(scene),head=scene.getObjectByName('head'),body=scene.getObjectByName('body');
 function play(name){mixer.stopAllAction();const clip=animations.find(c=>c.name===name),action=mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();return clip;}
 const attack=play('attack');mixer.setTime(0);scene.updateMatrixWorld(true);const start=head.getWorldPosition(new THREE.Vector3());
 mixer.setTime(attack.duration*.6);scene.updateMatrixWorld(true);assert.ok(head.getWorldPosition(new THREE.Vector3()).z<start.z-.025,'bite reaches forward');
 mixer.setTime(attack.duration);scene.updateMatrixWorld(true);assert.ok(head.getWorldPosition(new THREE.Vector3()).distanceTo(start)<1e-5,'bite returns to rest');
 const idle=play('idle');mixer.setTime(0);scene.updateMatrixWorld(true);const low=body.getWorldPosition(new THREE.Vector3());mixer.setTime(idle.duration*.5);scene.updateMatrixWorld(true);const high=body.getWorldPosition(new THREE.Vector3());assert.ok(high.y>low.y&&Math.abs(high.x-low.x)<1e-5&&Math.abs(high.z-low.z)<1e-5,'breathing is vertical');
 console.log('PASS '+kind+' forward bite, exact recovery and vertical breathing');
 for(const name of ['walk','attack','death']){const clip=play(name);for(let i=0;i<=24;i++){mixer.setTime(clip.duration*i/24);scene.updateMatrixWorld(true);const box=bounds();assert.ok(box.min.y>-.003,`${kind} ${name} penetrates floor at ${i}: ${box.min.y}`);assert.ok(box.min.y<.008,'ground contact is retained');}}
 console.log('PASS '+kind+' real skin stays grounded through 75 gait/bite/collapse samples');
}
