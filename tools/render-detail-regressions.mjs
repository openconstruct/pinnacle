import assert from 'node:assert/strict';
import fs from 'node:fs';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
// Texture pixels are tested in the browser; this suite only needs synchronous
// fallback canvases. Image events remain pending without timers or network.
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})}),createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
const THREE=await import('three');
const {buildDoor}=await import('../client/render/door.js');
const {buildChest}=await import('../client/render/chest.js');
const {buildLoot}=await import('../client/render/loot.js');
const {finishHandheld}=await import('../client/render/finishes.js');
const {cloneMaterials,disposeObject}=await import('../client/render/dispose.js');
let passed=0;
function check(name,fn){fn();passed++;console.log('PASS '+name);}
check('both door orientations retain the exact closed grid span and fixed hinge',()=>{
  for(const axis of ['x','z']){
    const door=buildDoor({x:3,z:7,axis,material:'wood',style:'plank'}),bounds=new THREE.Box3().setFromObject(door);
    const span=axis==='x'?'z':'x',cell=axis==='x'?7:3;
    assert.ok(Math.abs(bounds.min[span]-cell)<1e-6);assert.ok(Math.abs(bounds.max[span]-(cell+1))<1e-6);
    assert.ok(Math.abs(bounds.max.y-2.4)<1e-6);
    const hinge=door.position.clone();door.rotation.y=1.9;assert.ok(door.position.equals(hinge));
    let meshes=0;door.traverse(o=>{if(o.isMesh)meshes++;});assert.equal(meshes,2);disposeObject(door);
  }
});
check('chest opens around its back hinge and keeps static body geometry intact',()=>{
  const chest=buildChest(),lid=chest.userData.lid,hinge=lid.position.clone(),body=chest.children[0];
  const bodyBefore=new THREE.Box3().setFromObject(body);lid.rotation.x=-1.1;chest.updateMatrixWorld(true);
  assert.ok(lid.position.equals(hinge));assert.ok(new THREE.Box3().setFromObject(body).equals(bodyBefore));
  assert.equal(lid.children.length,2);assert.equal(chest.children.length,3);disposeObject(chest);
});
check('changing handheld finishes cannot mutate cached source materials',()=>{
  const sourceMat=new THREE.MeshStandardMaterial({color:0xdddddd,metalness:.85});sourceMat.name='fp_metal';sourceMat.userData.sharedAsset=true;
  const source=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),sourceMat);source.geometry.userData.sharedAsset=true;
  const wood=cloneMaterials(source.clone()),steel=cloneMaterials(source.clone());
  finishHandheld(wood,{kind:'weapon',material:'wood'});finishHandheld(steel,{kind:'weapon',material:'steel'});
  assert.equal(sourceMat.metalness,.85);assert.equal(sourceMat.map,null);assert.notEqual(wood.material,steel.material);
  assert.equal(wood.material.metalness,.03);assert.equal(steel.material.metalness,.62);
  disposeObject(wood);disposeObject(steel);
});
check('loot and chest resources dispose once while preserving cached PBR maps',()=>{
  const objects=[buildChest(),...['scroll','spellbook','jewelry','food','wand','shield','armor','weapon'].map(kind=>buildLoot({kind,type:'sword1h',size:'ration',material:'steel'}))];
  for(const root of objects){
    const owned=new Set(),shared=new Set();root.traverse(o=>{
      if(o.geometry)owned.add(o.geometry);if(o.material)owned.add(o.material);
      for(const value of Object.values(o.material??{}))if(value?.isTexture)shared.add(value);
    });
    const counts=new Map();for(const resource of [...owned,...shared]){counts.set(resource,0);resource.addEventListener('dispose',()=>counts.set(resource,counts.get(resource)+1));}
    disposeObject(root);for(const resource of owned)assert.equal(counts.get(resource),1);for(const resource of shared)assert.equal(counts.get(resource),0);
  }
});
check('local weathered wood maps retain their supplied 1K resolution',()=>{
  for(const channel of ['diff','nor_gl','rough','ao']){const data=fs.readFileSync(new URL(`../art/pbr/dark_wooden_planks_${channel}_1k.png`,import.meta.url));assert.equal(data.readUInt32BE(16),1024);assert.equal(data.readUInt32BE(20),1024);}
});
console.log(`${passed} render detail regressions passed`);
