import assert from 'node:assert/strict';
import fs from 'node:fs';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');const {buildStonePortal,buildVault,addStonePiers}=await import('../client/render/masonry.js');
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})}),createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
let passed=0;function check(name,fn){fn();passed++;console.log('PASS '+name);}
function glb(name){const b=fs.readFileSync(new URL('../art/mesh/'+name+'.glb',import.meta.url));assert.equal(b.readUInt32LE(0),0x46546c67);const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));const start=20+b.readUInt32LE(12)+8;return {j,b,start};}
const assets=JSON.parse(fs.readFileSync(new URL('../art/source/workshop-manifest.json',import.meta.url)));
check('30 workshop GLBs have finite bounds, normals, UVs and two finishes at most',()=>{
 assert.equal(assets.length,30);
 for(const a of assets){const {j}=glb(a.name);let triangles=0;
  for(const mesh of j.meshes)for(const p of mesh.primitives){const pos=j.accessors[p.attributes.POSITION];assert.ok(pos.min.every(Number.isFinite)&&pos.max.every(Number.isFinite));assert.ok(p.attributes.NORMAL!==undefined&&p.attributes.TEXCOORD_0!==undefined&&p.attributes.COLOR_0!==undefined);triangles+=j.accessors[p.indices].count/3;}
  assert.ok(triangles<=4000,`${a.name} has ${triangles} triangles`);assert.ok(j.materials.length<=2);assert.ok(fs.statSync(new URL('../art/mesh/'+a.name+'.glb',import.meta.url)).size<500000);
 }
});
check('all rebuilt creatures retain a skin and the five game animation clips',()=>{
 for(const kind of ['rat','fox','jackal','wolf','dog','cat','jaguar','tiger','bat','spider','scorpion','ant','giantbeetle','newt','gecko','iguana']){const {j,b,start}=glb('mesh_foe_'+kind);assert.equal(j.skins.length,1);assert.ok(j.skins[0].joints.length>=4);if(['rat','cat','jaguar','tiger'].includes(kind))assert.equal(j.skins[0].joints.length,15);if(['fox','jackal','wolf','dog'].includes(kind))assert.equal(j.skins[0].joints.length,24);assert.deepEqual(j.animations.map(a=>a.name).sort(),['attack','death','hit','idle','walk']);
  for(const mesh of j.meshes)for(const p of mesh.primitives){assert.ok(p.attributes.JOINTS_0!==undefined);assert.ok(p.attributes.WEIGHTS_0!==undefined);const a=j.accessors[p.attributes.WEIGHTS_0],v=j.bufferViews[a.bufferView];assert.equal(a.componentType,5126);
   for(let i=0;i<a.count;i++){let sum=0;for(let k=0;k<4;k++)sum+=b.readFloatLE(start+v.byteOffset+(a.byteOffset||0)+i*(v.byteStride||16)+k*4);assert.ok(Math.abs(sum-1)<1e-4);}
  }assert.ok(j.nodes.some(n=>n.rotation&&Math.abs(n.rotation[1])>.999),'exported animal root faces -Z');
 }
});
check('six crew bodies retain race height, 14 joints and all gameplay clips',()=>{
 for(const race of ['human','elf','dwarf'])for(const garb of ['robes','pants']){
  const {j,b,start}=glb('mesh_char_'+race+'_'+garb);assert.equal(j.skins.length,1);assert.equal(j.skins[0].joints.length,14);
  assert.deepEqual(j.animations.map(a=>a.name).sort(),['attack','death','hit','idle','walk']);
  const bound=j.meshes.flatMap(m=>m.primitives.map(p=>j.accessors[p.attributes.POSITION]));
  const height=Math.max(...bound.map(a=>a.max[1]));assert.ok(Math.abs(height-({human:1.68,elf:1.78,dwarf:1.29}[race]))<.035);
  assert.ok(j.nodes.some(n=>n.name==='armRHand'));let triangles=0;
  for(const m of j.meshes)for(const p of m.primitives){triangles+=j.accessors[p.indices].count/3;assert.ok(p.attributes.NORMAL!==undefined&&p.attributes.TEXCOORD_0!==undefined);
   const a=j.accessors[p.attributes.WEIGHTS_0],v=j.bufferViews[a.bufferView];
   for(let i=0;i<a.count;i++){let sum=0;for(let k=0;k<4;k++)sum+=b.readFloatLE(start+v.byteOffset+(a.byteOffset||0)+i*(v.byteStride||16)+k*4);assert.ok(Math.abs(sum-1)<1e-4);}
  }assert.ok(triangles<20000);assert.equal(j.materials.length,race==='dwarf'?8:7);const face=j.materials.find(m=>m.name.startsWith('character_skin_face'));assert.ok(face?.pbrMetallicRoughness.baseColorTexture);assert.equal(j.images.length,1);assert.equal(j.images[0].mimeType,'image/png');
 }
});
check('hand exports have independently controllable open and cast poses',()=>{
 for(const side of ['L','R']){const {j}=glb('mesh_fp_hand_'+side);assert.deepEqual(j.meshes[0].extras.targetNames,['pose_open','pose_cast']);assert.ok(j.meshes[0].primitives.some(p=>p.targets?.length===2));}
});
check('rebuilt blades keep the legacy negative-Z tip and positive-Z grip',()=>{
 for(const name of ['sword1h','sword2h','dagger']){
  const {j}=glb('mesh_fp_'+name),bounds=j.meshes.flatMap(m=>m.primitives.map(p=>j.accessors[p.attributes.POSITION]));
  assert.ok(Math.min(...bounds.map(b=>b.min[2]))<-(name==='dagger'?.3:.7));
  assert.ok(Math.max(...bounds.map(b=>b.max[2]))>.12);
 }
});
check('portal stones preserve the full door leaf opening in both axes',()=>{
 for(const axis of ['x','z']){const p=buildStonePortal({x:3,z:7,axis},'tex_wall_masonry');p.updateMatrixWorld(true);const a=p.geometry.attributes.position;
  for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i);if(v.y<2.39)assert.ok(Math.abs(v.x)>=.5,'stone intrudes into leaf span');}
 }
});
check('vault follows room bounds and piers do not appear on technology floors',()=>{
 const r={x:2,z:4,w:4,h:7},m=new THREE.MeshStandardMaterial(),v=buildVault(r,m);v.geometry.computeBoundingBox();const b=v.geometry.boundingBox;assert.equal(b.min.x,2);assert.equal(b.max.x,6);assert.equal(b.min.z,4);assert.equal(b.max.z,11);assert.ok(b.min.y>=2.34&&b.max.y<=3.01);
 const g=new THREE.Group();addStonePiers(g,{wallTex:'tex_wall_tech',w:4,h:4,walls:[[1,1]]},new Set(['1,1']));assert.equal(g.children.length,0);
});
check('all nine remaining land/air animal exports have anatomical geometry, normalized rigs and all five clips',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../art/source/remaining-animal-manifest.json',import.meta.url)));assert.equal(manifest.length,9);
 for(const record of manifest){const {j,b,start}=glb(record.name);assert.equal(j.skins.length,1);assert.deepEqual(j.animations.map(a=>a.name).sort(),['attack','death','hit','idle','walk']);assert.ok(j.skins[0].joints.length>=4);assert.ok(record.triangles>=3800&&record.triangles<15000);assert.ok(j.materials.length<=5);
  for(const mesh of j.meshes)for(const p of mesh.primitives){const pos=j.accessors[p.attributes.POSITION];assert.ok(pos.min.every(Number.isFinite)&&pos.max.every(Number.isFinite));assert.ok(p.attributes.NORMAL!==undefined&&p.attributes.TEXCOORD_0!==undefined);const a=j.accessors[p.attributes.WEIGHTS_0],v=j.bufferViews[a.bufferView];
   for(let i=0;i<a.count;i++){let sum=0;for(let k=0;k<4;k++)sum+=b.readFloatLE(start+v.byteOffset+(a.byteOffset||0)+i*(v.byteStride||16)+k*4);assert.ok(Math.abs(sum-1)<1e-4,record.name+' weight '+sum);}
  }
 }
});
check('crocodile body and tail export reptile scales rather than mammalian fur',()=>{
 const {j}=glb('mesh_foe_crocodile');
 assert.ok(j.materials.some(m=>m.name.startsWith('creature_anatomical_scale')));
 assert.ok(!j.materials.some(m=>m.name.startsWith('creature_fur')));
});
console.log(`${passed} Blender asset regressions passed`);
