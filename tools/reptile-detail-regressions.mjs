import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');
const {loadRig}=await import('./load-rig.mjs');
const footprints={newt:.3479,gecko:.3875,iguana:1.1599};
for(const kind of Object.keys(footprints)){
 const {scene,animations}=await loadRig('mesh_foe_'+kind);
 const meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
 assert.equal(meshes[0].skeleton.bones.length,14);
 assert.deepEqual(animations.map(c=>c.name).sort(),['attack','death','hit','idle','walk']);
 const materials=new Set(meshes.flatMap(o=>Array.isArray(o.material)?o.material:[o.material]));
 assert.equal(materials.size,2,'skin and eyes stay in two material batches');
 assert.ok([...materials].some(m=>m.name.startsWith(kind==='newt'?'creature_anatomical_amphibian':'creature_scale_')));
 let triangles=0,blended=0;
 for(const m of meshes){triangles+=m.geometry.index.count/3;const weights=m.geometry.attributes.skinWeight;
  for(let i=0;i<weights.count;i++){let total=0,influences=0;for(let k=0;k<4;k++){const w=weights.getComponent(i,k);assert.ok(Number.isFinite(w)&&w>=0);total+=w;if(w>.01)influences++;}assert.ok(Math.abs(total-1)<1e-4);if(influences>1)blended++;}
 }
 assert.ok(triangles<12000);assert.ok(blended>300,'connected anatomy blends across neck, limb roots and tail');
 scene.updateMatrixWorld(true);
 function bounds(){const box=new THREE.Box3();for(const m of meshes){const p=new THREE.Vector3();for(let i=0;i<m.geometry.attributes.position.count;i++){m.getVertexPosition(i,p);assert.ok(p.toArray().every(Number.isFinite));box.expandByPoint(p.applyMatrix4(m.matrixWorld));}}return box;}
 const rest=bounds(),size=rest.getSize(new THREE.Vector3());assert.ok(Math.abs(Math.max(size.x,size.z)-footprints[kind])<.002,'established species footprint');
 console.log('PASS '+kind+' finite connected skin, blended joints, footprint and two-finish budget');
 const mixer=new THREE.AnimationMixer(scene),head=scene.getObjectByName('head');
 const attack=animations.find(c=>c.name==='attack'),action=mixer.clipAction(attack).setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
 mixer.setTime(0);scene.updateMatrixWorld(true);const start=head.getWorldPosition(new THREE.Vector3());
 mixer.setTime(attack.duration*.5);scene.updateMatrixWorld(true);const peak=head.getWorldPosition(new THREE.Vector3());assert.ok(peak.z<start.z-.002,'bite moves forward');
 mixer.setTime(attack.duration);scene.updateMatrixWorld(true);assert.ok(head.getWorldPosition(new THREE.Vector3()).distanceTo(start)<1e-5,'attack returns to rest');
 mixer.stopAllAction();const idle=animations.find(c=>c.name==='idle');mixer.clipAction(idle).play();
 mixer.setTime(0);scene.updateMatrixWorld(true);const body=scene.getObjectByName('body'),low=body.getWorldPosition(new THREE.Vector3());
 mixer.setTime(idle.duration*.25);scene.updateMatrixWorld(true);const high=body.getWorldPosition(new THREE.Vector3());assert.ok(Math.abs(high.z-low.z)<1e-5&&Math.abs(high.x-low.x)<1e-5,'breathing does not slide along the floor');
 mixer.stopAllAction();const walk=animations.find(c=>c.name==='walk');mixer.clipAction(walk).play();
 for(let i=0;i<=16;i++){mixer.setTime(walk.duration*i/16);scene.updateMatrixWorld(true);const box=bounds();assert.ok(box.min.y>-.004,`${kind} walk penetrates floor at ${i}: ${box.min.y}`);assert.ok(box.min.y<.02,'walk retains ground support');}
 console.log('PASS '+kind+' forward bite, rest recovery, vertical breathing and supported gait');
 mixer.stopAllAction();const death=animations.find(c=>c.name==='death'),fall=mixer.clipAction(death).setLoop(THREE.LoopOnce,1);fall.clampWhenFinished=true;fall.play();
 for(let i=0;i<=24;i++){mixer.setTime(death.duration*i/24);scene.updateMatrixWorld(true);const box=bounds();assert.ok(box.min.y>-.003,`${kind} collapse penetrates floor at ${i}: ${box.min.y}`);assert.ok(box.min.y<.005,'collapse stays on the floor');}
 console.log('PASS '+kind+' actual skinned collapse stays grounded through 25 samples');
}
