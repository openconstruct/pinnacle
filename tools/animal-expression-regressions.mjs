import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
for(const kind of ['ape','monkey']){
 const bytes=await fs.readFile(new URL('../art/mesh/mesh_foe_'+kind+'.glb',import.meta.url));
 const glb=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const mixer=new THREE.AnimationMixer(glb.scene),clip=glb.animations.find(a=>a.name==='attack');
 const action=mixer.clipAction(clip).setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
 const jaw=glb.scene.getObjectByName('jaw'),head=glb.scene.getObjectByName('head');assert.ok(jaw&&head);
 const bone=n=>glb.scene.getObjectByName(n).getWorldPosition(new THREE.Vector3()).toArray();
 function sample(t){mixer.setTime(t);glb.scene.updateMatrixWorld(true);return {jaw:jaw.quaternion.toArray(),right:bone('frontRLower'),left:bone('frontLLower')};}
 const rest=sample(0),peak=sample(clip.duration*.64),end=sample(clip.duration);

 assert.ok(peak.jaw.some((v,i)=>Math.abs(v-rest.jaw[i])>.1),'jaw must articulate');
 for(let i=0;i<4;i++)assert.ok(Math.abs(end.jaw[i]-rest.jaw[i])<1e-5,'jaw returns to rest');
 assert.ok(peak.right[2]<rest.right[2]-.1,'striking hand reaches forward');
 assert.ok(Math.abs(peak.left[1]-rest.left[1])<.03,'supporting elbow stays planted');
 console.log('PASS '+kind+' jaw articulation, forward strike, support and rest recovery');
}
