import assert from 'node:assert/strict';import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})}),createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
const THREE=await import('three'),{getTexture}=await import('../client/render/assets.js'),{batchStaticWorld}=await import('../client/render/static-batches.js');
const root=new THREE.Group(),sourceGeometry=new THREE.PlaneGeometry(2,2);sourceGeometry.userData.sharedAsset=true;
const sourceUV=sourceGeometry.attributes.uv.array.slice();const original=[];
for(const [i,rx,ry] of [[0,2,3],[1,5,2]]){const m=new THREE.MeshStandardMaterial({map:getTexture('pbr_masonry',rx,ry),normalMap:getTexture('pbr_masonry',rx,ry,'normal')});original.push(m);const o=new THREE.Mesh(sourceGeometry,m);o.position.x=1+i*2;root.add(o);}
batchStaticWorld(root);assert.equal(root.children.length,1,'different tiling must share one batch');const batch=root.children[0],uv=batch.geometry.attributes.uv;
assert.equal(batch.material.map.repeat.x,1);assert.equal(batch.material.normalMap.repeat.y,1);
for(let i=0;i<uv.count;i++){const rx=i<6?2:5,ry=i<6?3:2;assert.ok(Math.abs(uv.getX(i))<1e-5||Math.abs(uv.getX(i)-rx)<1e-5);assert.ok(Math.abs(uv.getY(i))<1e-5||Math.abs(uv.getY(i)-ry)<1e-5);}
assert.deepEqual(sourceGeometry.attributes.uv.array,sourceUV);assert.equal(original[0].map.repeat.x,2);assert.equal(original[1].map.repeat.x,5);
console.log('PASS tiling differences merge while preserving both texture channels and cached source UVs');
const mismatch=new THREE.Group(),m=new THREE.MeshStandardMaterial({map:getTexture('pbr_masonry',2,3),normalMap:getTexture('pbr_masonry',4,1,'normal')});const unchanged=new THREE.Mesh(sourceGeometry,m);unchanged.position.x=2;mismatch.add(unchanged);batchStaticWorld(mismatch);assert.equal(mismatch.children[0].material,m);assert.deepEqual(mismatch.children[0].geometry.attributes.uv.array,sourceGeometry.toNonIndexed().attributes.uv.array);
console.log('PASS independently transformed channels retain the original material and UV mapping');
