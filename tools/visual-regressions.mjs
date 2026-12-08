// Exposed architecture must retain the simulation's exact grid boundaries.
import assert from 'node:assert/strict';
import {wallSurfaceData} from '../client/render/architecture.js';
import {generateFloor} from '../sim/floorgen.js';
import {Rng} from '../sim/rng.js';
import fs from 'node:fs';
let passed=0;
function check(name,fn){fn();passed++;console.log('PASS '+name);}
check('wall surfaces omit shared and out-of-floor faces',()=>{
  assert.equal(wallSurfaceData([[1,1]],4,4).positions.length/3,4*18);
  assert.equal(wallSurfaceData([[1,1],[2,1]],5,4).positions.length/3,6*18);
  assert.equal(wallSurfaceData([[0,0]],4,4).positions.length/3,2*18);
});
check('every wall triangle faces its exposed cell and has valid UV/color data',()=>{
  const d=wallSurfaceData([[1,1]],4,4);
  assert.equal(d.normals.length,d.positions.length);assert.equal(d.colors.length,d.positions.length);
  assert.equal(d.uvs.length,d.positions.length/3*2);
  for(let i=0;i<d.positions.length;i+=9){
    const a=d.positions.slice(i,i+3),b=d.positions.slice(i+3,i+6).map((v,j)=>v-a[j]),c=d.positions.slice(i+6,i+9).map((v,j)=>v-a[j]);
    const cross=[b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0]];
    assert.ok(cross.reduce((n,v,j)=>n+v*d.normals[i+j],0)>0);
  }
  assert.ok(d.uvs.every(Number.isFinite));assert.ok(d.colors.every(v=>v>=0&&v<=1));
});
check('adjacent wall cells have identical UVs at their shared vertical edge',()=>{
  const d=wallSurfaceData([[1,1],[2,1]],5,4),edges=[];
  for(let i=0;i<d.positions.length/3;i++)if(d.positions[i*3]===2&&d.positions[i*3+2]===2&&d.normals[i*3+2]===1)
    edges.push([d.positions[i*3+1],...d.uvs.slice(i*2,i*2+2)]);
  assert.equal(edges.length,18);
  for(const y of [0,.3,2.65,3])assert.equal(new Set(edges.filter(e=>e[0]===y).map(e=>JSON.stringify(e.slice(1)))).size,1);
});
check('generated masonry and technology floors retain exact wall planes',()=>{
  for(const floor of [1,60,101]){
    const plan=generateFloor(new Rng(20261011),floor).plan,d=wallSurfaceData(plan.walls,plan.w,plan.h);
    assert.ok(d.positions.length>0);const occupied=new Set(plan.walls.map(([x,z])=>`${x},${z}`));
    for(let i=0;i<d.positions.length;i+=9){
      const x=(d.positions[i]+d.positions[i+3]+d.positions[i+6])/3,z=(d.positions[i+2]+d.positions[i+5]+d.positions[i+8])/3;
      const dx=d.normals[i],dz=d.normals[i+2];
      assert.ok(occupied.has(`${Math.floor(x-dx*.01)},${Math.floor(z-dz*.01)}`));
      assert.ok(!occupied.has(`${Math.floor(x+dx*.01)},${Math.floor(z+dz*.01)}`));
    }
  }
});
check('all local PBR maps retain the supplied resolution and aspect ratio',()=>{
  for(const set of ['Bricks089','PavingStones138'])for(const channel of ['Color','NormalGL','Roughness','AmbientOcclusion']){
    const p=new URL(`../art/pbr/${set}_1K-PNG_${channel}.png`,import.meta.url),data=fs.readFileSync(p);
    assert.equal(data.subarray(1,4).toString(),'PNG');assert.equal(data.readUInt32BE(16),set==='Bricks089'?1024:512);assert.equal(data.readUInt32BE(20),set==='Bricks089'?512:1024);
  }
});
console.log(`${passed} visual regressions passed`);
