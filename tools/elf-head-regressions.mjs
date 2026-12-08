import assert from 'node:assert/strict';
import {loadRig} from './load-rig.mjs';
function face(root){let result;root.traverse(o=>{if(o.material?.name.startsWith('character_skin_face'))result=o.geometry.attributes.position;});return result;}
const human=face((await loadRig('mesh_char_human_pants')).scene),elf=face((await loadRig('mesh_char_elf_pants')).scene);assert.equal(human.count,elf.count);
let crown=0,ears=0;
for(let i=0;i<human.count;i++){
 const y=human.getY(i)/1.68,dy=Math.abs(elf.getY(i)/1.78-y);
 if(y>.96){assert.ok(dy<.001,'ear shaping must not lift the temple/crown');crown++;}
 if(dy>.002)ears++;
}
assert.ok(crown>100&&ears>50,'both unchanged cranium and authored ear region are exercised');
console.log('PASS elf ear shaping changes the pinna while preserving the crown and temple height');
