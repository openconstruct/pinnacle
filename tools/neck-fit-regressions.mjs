import assert from 'node:assert/strict';import {loadRig} from './load-rig.mjs';
for(const race of ['human','elf','dwarf']){
 const height=({human:1.68,elf:1.78,dwarf:1.29})[race],scale=height/1.68;
 const {scene}=await loadRig('mesh_char_'+race+'_pants');let p;scene.traverse(o=>{if(o.material?.name.startsWith('character_skin_face'))p=o.geometry.attributes.position;});
 let tested=0;for(let i=0;i<p.count;i++)if(p.getY(i)<height*.827){assert.ok(Math.abs(p.getX(i))<.084*scale,'clavicle protrudes beyond the collar');assert.ok(Math.abs(p.getZ(i))<.084*scale,'neck depth protrudes beyond the collar');tested++;}
 assert.ok(tested>=10,'lower neck strip exercised');console.log('PASS '+race+' lower head/neck stays within the collar envelope');
}
