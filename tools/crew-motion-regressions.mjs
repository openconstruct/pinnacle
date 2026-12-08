import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
const {mountCrewWeapon}=await import('../client/render/crew-gear.js');
const {playClip,advanceClips}=await import('../client/render/creature-animation.js');
const THREE=await import('three');
const {loadRig:load}=await import('./load-rig.mjs');
const sword=await load('mesh_fp_sword1h');const swordBounds=new THREE.Box3().setFromObject(sword.scene);
for(const race of ['human','elf','dwarf'])for(const garb of ['robes','pants']){
 const glb=await load('mesh_char_'+race+'_'+garb),mixer=new THREE.AnimationMixer(glb.scene);let action;
 function pose(name,fraction){action?.stop();const clip=glb.animations.find(c=>c.name===name);action=mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();mixer.update(clip.duration*fraction);glb.scene.updateMatrixWorld(true);glb.scene.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.update();});}
 function bounds(){const box=new THREE.Box3(),p=new THREE.Vector3();glb.scene.traverse(o=>{if(o.isSkinnedMesh)for(let i=0;i<o.geometry.attributes.position.count;i++){o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld);assert.ok(p.toArray().every(Number.isFinite));box.expandByPoint(p);}});return box;}
 const joints=[];glb.scene.traverse(o=>{if(o.isBone)joints.push(o);});
 const rec={mixer,clips:Object.fromEntries(glb.animations.map(c=>[c.name,c])),seed:.23};
 playClip(rec,'idle');advanceClips(rec,.1);playClip(rec,'walk');advanceClips(rec,.04);
 const before=joints.map(o=>[...o.position.toArray(),...o.quaternion.toArray()]);
 playClip(rec,'hit');advanceClips(rec,0);
 joints.forEach((o,i)=>[...o.position.toArray(),...o.quaternion.toArray()].forEach((v,k)=>assert.ok(Math.abs(v-before[i][k])<1e-5,'actual bone transition continuity')));
 advanceClips(rec,.2);mixer.stopAllAction();
 let mixed=0;glb.scene.traverse(o=>{if(o.isSkinnedMesh){const weights=o.geometry.attributes.skinWeight;for(let i=0;i<weights.count;i++)if(weights.getY(i)>.01)mixed++;}});assert.ok(mixed>100,'elbows must have blended weights');

 pose('attack',.64);const attack=bounds();assert.ok(attack.min.y>-.012,'attack keeps feet at floor');
 for(let f=0;f<=20;f++){pose('death',f/20);const b=bounds();assert.ok(b.min.y>-.035&&b.min.y<.025,'death maintains floor contact '+b.min.y);}
 const dead=bounds();assert.ok(dead.max.y<.8,'corpse actually falls over');assert.ok(Math.abs(dead.min.y-.003)<.001,'corpse rests on floor');
 pose('idle',0);const rest=glb.scene.getObjectByName('body').position.clone();pose('idle',.25);const breath=glb.scene.getObjectByName('body').position;assert.ok(breath.y>rest.y,'breathing rises vertically');assert.ok(Math.abs(breath.z-rest.z)<.0001,'breathing does not slide forward');
 const held=mountCrewWeapon(sword.scene.clone(true),true),hand=glb.scene.getObjectByName('armRHand');hand.add(held);
 pose('idle',0);glb.scene.updateMatrixWorld(true);
 const grip=held.localToWorld(new THREE.Vector3(0,0,.06)),tip=held.localToWorld(new THREE.Vector3(0,0,swordBounds.min.z));
 assert.ok(tip.z>grip.z+.35,'blade projects ahead of the hand, not through the arm');assert.ok(tip.y>0,'resting blade clears the floor');
 hand.remove(held);
 console.log('PASS '+race+' '+garb+': blended elbows, seamless real-rig interruption, floor-safe attack/death vertical breathing and actual sword clearance');
}
