import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
import {createSim} from '../sim/sim.js';
import {foeSizeScale,foeProjectileRadius,smallFoeProjectileContact} from '../sim/foe-size.js';
import {foeBodyRadius} from '../sim/foe-crowd.js';
const T=await import('three'),{loadRig}=await import('./load-rig.mjs'),{foeVariant}=await import('../client/render/assets.js');
let count=0;const check=async(name,fn)=>{await fn();count++;console.log('PASS '+name);};
const foe=(kind,x=10,z=10,id=1)=>({kind,x,z,id,yaw:0,hp:100,statuses:[],atkCd:100,state:'aggro'});
await check('actual small ground meshes have readable enlarged bodies',async()=>{
 for(const [kind,minHeight] of [['rat',.35],['newt',.12],['gecko',.15],['centipede',.10]]){
  const {scene}=await loadRig('mesh_foe_'+kind);scene.scale.setScalar(foeVariant(kind).scale*1.2);scene.updateMatrixWorld(true);
  const b=new T.Box3();scene.traverse(m=>{if(m.isSkinnedMesh)for(let i=0;i<m.geometry.attributes.position.count;i++){const v=new T.Vector3();m.getVertexPosition(i,v);b.expandByPoint(v.applyMatrix4(m.matrixWorld));}});
  const size=b.getSize(new T.Vector3());assert.ok(size.y>=minHeight,kind+' remains too small');assert.ok(size.z>.8&&size.z<1.6,kind+' readable length fits the dungeon');
  assert.ok(foeBodyRadius(foe(kind))>=size.x*.45&&foeBodyRadius(foe(kind))<size.x,kind+' clearance fits the visible body');
 }
});
await check('authored variant proportions agree in render and simulation',()=>{
 for(const kind of ['rat_giant','bat_vampire','jackal_coyote','cat_lynx','snake_garter','iguana_lizard','cat_kitten','dog_little'])assert.equal(foeVariant(kind).scale,foeSizeScale(kind));
 assert.ok(foeVariant('rat_giant').scale>foeVariant('rat').scale);assert.ok(foeVariant('cat_kitten').scale<foeVariant('cat').scale);assert.ok(foeVariant('dog_little').scale<foeVariant('dog').scale);
});
await check('small targets do not catch shots through the old empty 70cm halo',()=>{
 for(const kind of ['rat','newt','gecko','bat','raven','bee','centipede','cat_kitten','dog_little']){
  const f=foe(kind);assert.equal(smallFoeProjectileContact(f,10.65,9,10.65,11),false,kind);assert.equal(smallFoeProjectileContact(f,10.15,9,10.15,11),true,kind);
  assert.ok(foeProjectileRadius(kind)>.25&&foeProjectileRadius(kind)<.6);
 }
});
function setup(){const sim=createSim({seed:42}),id=sim.start({race:'human',name:'Size QA'}),w=sim._world;Object.assign(w.floor,{w:20,h:20,wallSet:new Set(),doorMap:new Map(),foes:[],traps:[],trapMap:new Map()});w.rng.int=(min,max)=>max;return {sim,id,w};}
function arrow(id,x,z,vx=0,vz=0){return {owner:id,kind:'arrow',x,z,vx,vz,life:1,dice:[1,4],strDmg:0,agiHit:0,eff:1,pierce:1};}
await check('real projectile tick hits a small body crossed between frames, but rejects an empty halo',()=>{
 const {w,id}=setup(),f=foe('newt');w.floor.foes=[f];w.projectiles=[arrow(id,10.65,9,0,120)];w.tickProjectiles(1/60);assert.equal(f.hp,100);assert.equal(w.projectiles.length,1);
 w.projectiles=[arrow(id,10,9,0,120)];w.tickProjectiles(1/60);assert.ok(f.hp<100);assert.equal(w.projectiles.length,0);
});
await check('swept small-body hits cannot pass through intervening walls or closed doors',()=>{
 for(const door of [false,true]){const {w,id}=setup(),f=foe('gecko',10.5,12.5);w.floor.foes=[f];if(door)w.floor.doorMap.set('10,11',{open:false});else w.floor.wallSet.add('10,11');w.projectiles=[arrow(id,10.5,10.5,0,180)];w.tickProjectiles(1/60);assert.equal(f.hp,100);}
});
await check('enlarged small crowds separate and remain inside a one-cell corridor',()=>{
 const {sim,w}=setup();w.player(w.players.keys().next().value).x=10.5;w.player(w.players.keys().next().value).z=16.5;
 for(let x=0;x<20;x++)for(let z=0;z<20;z++)if(x!==10||z===0||z===19)w.floor.wallSet.add(x+','+z);
 w.floor.foes=['rat','newt','gecko','centipede'].map((kind,i)=>foe(kind,10.5,7+i*.95,i+1));
 for(let i=0;i<180;i++)sim.tick();
 for(const f of w.floor.foes){const r=foeBodyRadius(f);assert.ok(f.x-r>10&&f.x+r<11);}
 for(let i=0;i<w.floor.foes.length;i++)for(let j=i+1;j<w.floor.foes.length;j++){
  const a=w.floor.foes[i],b=w.floor.foes[j];assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=foeBodyRadius(a)+foeBodyRadius(b)+.03);
 }
});
console.log(count+' small creature regressions passed');
