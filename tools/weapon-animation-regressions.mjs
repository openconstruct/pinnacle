import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})}),createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
// Keep the asynchronous browser asset requests pending; supply the actual
// exported axe GLBs directly below without network or image dependencies.
const NativeRequest=globalThis.Request;
globalThis.Request=class extends NativeRequest {constructor(url,options){super(new URL(url,'http://pinnacle.test/'),options);}};
globalThis.fetch=()=>new Promise(()=>{});
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
const {Viewmodel}=await import('../client/render/viewmodel.js');
let passed=0;
async function check(name,fn){await fn();passed++;console.log('PASS '+name);}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function fixture(type){
 const camera=new THREE.PerspectiveCamera(),scene=new THREE.Scene(),vm=new Viewmodel(camera,scene);
 const slot={kind:'weapon',type,material:'steel',icon:'qa-'+type};
 const you={birth:'ballista',bars:{L:[slot],R:[slot]}};vm.sync(you,1);
 return {camera,vm,you};
}
function mirroredGeometry(camera,vm){
 camera.updateMatrixWorld(true);
 const meshes=side=>{const result=[];vm.hands[side].hold.traverse(o=>{if(o.isMesh)result.push(o);});return result;};
 const left=meshes('L'),right=meshes('R');assert.equal(left.length,right.length);
 for(let j=0;j<left.length;j++){
  const a=left[j].geometry.attributes.position,b=right[j].geometry.attributes.position;
  assert.equal(a.count,b.count);
  for(let i=0;i<a.count;i++){
   const l=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(left[j].matrixWorld);
   const r=new THREE.Vector3().fromBufferAttribute(b,i).applyMatrix4(right[j].matrixWorld);
   close(r.x,-l.x);close(r.y,l.y);close(r.z,l.z);
  }
 }
}
for(const type of ['axe1h','axe2h']){
 await check(`${type}: actual exported blade and haft mirror at rest, strike, recovery and completion`,async()=>{
  const {camera,vm,you}=fixture(type),bytes=await fs.readFile(new URL('../art/mesh/mesh_fp_'+type+'.glb',import.meta.url));
  const glb=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  for(const side of ['L','R']){const m=glb.scene.clone(true);m.scale.setScalar(.7);m.rotation.x=Math.PI/2;vm.hands[side].hold.clear();vm.hands[side].hold.add(m);}
  mirroredGeometry(camera,vm);vm.swing('L','slash');vm.swing('R','slash');
  for(let frame=0;frame<40;frame++){vm.sync(you,1/120);mirroredGeometry(camera,vm);}
  assert.equal(vm.hands.L.swing,0);assert.equal(vm.hands.R.swing,0);
 });
}
await check('fallback axe mirrors before the GLB arrives; left-hand path and timing stay unchanged',()=>{
 const {camera,vm,you}=fixture('axe1h');mirroredGeometry(camera,vm);
 vm.swing('L','slash');vm.swing('R','slash');vm.sync(you,.15);mirroredGeometry(camera,vm);
 const h=vm.hands.L;close(h.root.position.x,-.56);close(h.root.position.z,-.70);
 close(h.root.rotation.y,-.20);close(h.hold.rotation.x,-1.64);close(h.hold.rotation.z,.92);
 close(h.hold.position.z,-.09);close(h.swing,.5);assert.equal(h.hold.scale.x,1);
});
await check('changing the right bar away from an axe resets the reflected mount',()=>{
 const {vm,you}=fixture('axe1h');assert.equal(vm.hands.R.hold.scale.x,-1);
 for(const slot of [{kind:'weapon',type:'sword1h',icon:'sword'},{kind:'shield',icon:'shield'},null]){
  you.bars.R=[slot];vm.sync(you,1/60);assert.equal(vm.hands.R.hold.scale.x,1);
 }
});
await check('palm focuses retain all six school hues without emissive white spheres or extra lights',()=>{const {vm,you}=fixture('axe1h');for(const school of ['ballista','viscus','miasma','plasma','pneuma','vita']){you.bars.L=[{kind:'spell',school,spell:school,icon:'spell-'+school}];vm.sync(you,1/60);const h=vm.hands.L;assert.ok(h.focus);assert.equal(h.focus.userData.spellSchool,school);assert.equal(h.focus.children.length,1);assert.ok(h.focus.children[0].material.isShaderMaterial);assert.equal(h.focus.children[0].material.uniforms.hue.value.getHex(),({ballista:0x9aa1ab,viscus:0x2fa3c7,miasma:0x8fd6b4,plasma:0xff7a29,pneuma:0xb48cff,vita:0x7fd75a})[school]);assert.ok(!h.focus.children.some(o=>o.isLight));}});
await check('cast flashes use the casting school at bounded strength and fade without changing the opposite hand',()=>{const {vm,you}=fixture('axe1h');you.bars.L=[{kind:'spell',school:'viscus',icon:'viscus'}];vm.sync(you,.016);vm.castFlash('L','plasma');vm.sync(you,.05);const h=vm.hands.L;assert.equal(h.flashColor.getHex(),0xff7a29);assert.ok(Math.max(...h.skinMaterial.emissive.toArray())<=.25);assert.equal(vm.hands.R.flash,0);vm.sync(you,.5);assert.equal(h.flash,0);assert.equal(h.skinMaterial.emissive.getHex(),0);});
console.log(`${passed} weapon animation regressions passed`);
