import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
const {clone}=await import('three/addons/utils/SkeletonUtils.js');
const {loadRig}=await import('./load-rig.mjs');
const {cloneMaterials,disposeObject}=await import('../client/render/dispose.js');
const {identityHash,applyCharacterIdentity}=await import('../client/render/character-identity.js');
for(const race of ['human','elf','dwarf']){
 const {scene}=await loadRig('mesh_char_'+race+'_pants');
 let original;scene.traverse(o=>{if(o.material?.name.startsWith('character_skin_face'))original=o;});
 original.geometry.userData.sharedAsset=true;
 const untouched=original.geometry.attributes.position.array.slice(),baseColor=original.material.color.toArray();
 const chosen=[];for(let id=1;chosen.filter(Boolean).length<6;id++){const key=`crew_husk:${id}:${race}`,slot=identityHash(key)%6;if(!chosen[slot])chosen[slot]=key;}
 const shapes=new Set();
 for(const key of chosen){
  const root=cloneMaterials(clone(scene));let face,eye;root.traverse(o=>{if(o.material?.name.startsWith('character_skin_face'))face=o;if(o.material?.name.startsWith('character_sclera'))eye=o;});
  const eyeGeometry=eye.geometry;applyCharacterIdentity(root,key,race);
  assert.notEqual(face.geometry,original.geometry);assert.equal(face.geometry.userData.sharedAsset,false);assert.equal(eye.geometry,eyeGeometry,'eye geometry remains aligned');
  const p=face.geometry.attributes.position,n=face.geometry.attributes.normal;let changed=0;
  for(let i=0;i<p.count;i++){
   for(let k=0;k<3;k++){const v=p.array[i*3+k];assert.ok(Number.isFinite(v));if(Math.abs(v-untouched[i*3+k])>1e-5)changed++;}
   assert.ok(Number.isFinite(n.getX(i)+n.getY(i)+n.getZ(i)));
   const yy=untouched[i*3+1]/({human:1.68,elf:1.78,dwarf:1.29})[race];
   if(yy<.846)for(let k=0;k<3;k++)assert.equal(p.array[i*3+k],untouched[i*3+k],'neck seam remains fixed');
  }
  assert.ok(changed>300,'identity changes actual head geometry');shapes.add(JSON.stringify([...p.array]));
  const owned=face.geometry,once=p.array.slice();applyCharacterIdentity(root,'another-key',race);assert.equal(face.geometry,owned);assert.deepEqual(p.array,once,'identity cannot change on repeated application');
  let disposed=0;owned.addEventListener('dispose',()=>disposed++);disposeObject(root);assert.equal(disposed,1,'owned head geometry released');
 }
 assert.equal(shapes.size,6);assert.deepEqual(original.geometry.attributes.position.array,untouched);assert.deepEqual(original.material.color.toArray(),baseColor);
 console.log('PASS '+race+': six actual head shapes, fixed eyes/neck, stable identities, cached-source isolation and owned geometry disposal');
}
