import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})}),createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
const {generateFloor}=await import('../sim/floorgen.js');const {Rng}=await import('../sim/rng.js');
const {planDressing,buildDressing}=await import('../client/render/dressing.js');
const {FX}=await import('../client/render/fx.js');const {buildProjectile,updateProjectile,TRAIL_SAMPLES}=await import('../client/render/magic.js');
const {foeVisible}=await import('../client/render/visibility.js');
const {disposeObject}=await import('../client/render/dispose.js');
let passed=0;function check(name,f){f();console.log('PASS '+name);passed++;}
check('dressing is deterministic, wall-mounted and clear of doors, stairs and authored props',()=>{
 let total=0;
 for(const floor of [1,10,60,101])for(let seed=0;seed<12;seed++){
  const plan=generateFloor(new Rng(seed),floor).plan,before=JSON.stringify(plan),a=planDressing(plan);total+=a.length;
  assert.deepEqual(a,planDressing(plan));assert.equal(JSON.stringify(plan),before);
  const walls=new Set(plan.walls.map(p=>p.join(',')));
  for(const p of a){assert.ok(walls.has(`${p.wx},${p.wz}`));assert.ok(!walls.has(`${Math.floor(p.x)},${Math.floor(p.z)}`));
   for(const d of plan.doors)assert.ok(Math.hypot(p.x-d.x-.5,p.z-d.z-.5)>=2);
   for(const q of [plan.stairs,plan.shaft].filter(Boolean))assert.ok(Math.hypot(p.x-q.x-.5,p.z-q.z-.5)>=2.2);
   for(const q of plan.props)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=1.3);
   assert.equal(p.role==='service',plan.wallTex==='tex_wall_tech');
  }
 }assert.ok(total>500);
});
check('dressing batches merge all finishes without errors or invalid geometry',()=>{
 for(const floor of [1,60,101]){const root=buildDressing(generateFloor(new Rng(20261011),floor).plan);assert.ok(root.children.length>=2&&root.children.length<=6);
  root.traverse(o=>{if(!o.isMesh)return;assert.ok(o.geometry.attributes.position.count>0);assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));assert.ok([...o.geometry.attributes.normal.array].every(Number.isFinite));});disposeObject(root);
 }
});
check('heavy spell traffic cannot exceed the pool and all effects expire',()=>{
 const scene=new THREE.Scene(),fx=new FX(scene);
 for(let i=0;i<100;i++)fx.event({t:'fx',kind:'impact',pos:[1,1,2],school:['plasma','viscus','pneuma'][i%3]});
 assert.equal(fx.parts.length,600);assert.equal(fx.free.length,0);assert.equal(fx.impacts.length,24);
 for(let i=0;i<240;i++)fx.update(1/60,new THREE.PerspectiveCamera());
 assert.equal(fx.parts.length,0);assert.equal(fx.free.length,600);assert.equal(fx.impacts.length,0);assert.equal(scene.children.length,3);assert.ok(fx.impactPool.batches.every(b=>!b.visible&&b.count===0));
 fx.event({t:'fx',kind:'impact',pos:[0,1,0],school:'plasma'});fx.clear();assert.equal(fx.parts.length,0);assert.equal(fx.free.length,600);assert.equal(fx.impacts.length,0);assert.equal(fx.points.geometry.drawRange.count,0);
 fx.dispose();assert.equal(scene.children.length,0);
});
check('each school and mundane arrows retain finite visual geometry through updates',()=>{
 for(const school of [null,'plasma','viscus','miasma','pneuma','vita','ballista']){
  const p={id:1,school,pos:[0,1,0]},g=buildProjectile(p);
  for(let i=0;i<50;i++){p.pos=[i*.2,1,i*.1];updateProjectile(g,p,1/60,i/60);assert.ok(g.userData.history.length<=TRAIL_SAMPLES);}
  g.traverse(o=>{if(o.geometry)assert.ok([...o.geometry.attributes.position.array].every(Number.isFinite));});
  if(school){assert.ok(g.userData.trail.geometry.drawRange.count>0);p.pos=[50,1,50];updateProjectile(g,p,1/60,1);assert.equal(g.userData.history.length,1);assert.equal(g.userData.trail.geometry.drawRange.count,0);}
  disposeObject(g);
 }
});
check('stationary projectiles shed old trails rather than leaving persistent ribbons',()=>{
 const p={school:'plasma',pos:[0,1,0]},g=buildProjectile(p);updateProjectile(g,p,.016,0);p.pos=[.3,1,0];updateProjectile(g,p,.016,.016);assert.ok(g.userData.trail.geometry.drawRange.count>0);
 updateProjectile(g,p,.3,.4);assert.equal(g.userData.trail.geometry.drawRange.count,0);disposeObject(g);
});
check('occlusion preserves openings, nearby foes, corner peeks and elevated cameras',()=>{
 const wall=new Set(Array.from({length:10},(_,i)=>`3,${i}`));const eye=[1.5,1.7,4.5],pos=[5,0,4.5];
 assert.equal(foeVisible(wall,eye,pos,.4),false);
 assert.equal(foeVisible(wall,[3.3,1.7,4.5],[3.8,0,4.5],.4),true);
 assert.equal(foeVisible(wall,[1.5,3.2,4.5],pos,.4),true);
 wall.delete('3,4');assert.equal(foeVisible(wall,eye,pos,.4),true);
 const corner=new Set(['3,4']);assert.equal(foeVisible(corner,eye,[5,0,3.8],1),true);
});
console.log(`${passed} combat visual regressions passed`);
