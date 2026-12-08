import assert from 'node:assert/strict';
import {FOES,pickFoeKind} from '../sim/foes.js';
import {generateFloor} from '../sim/floorgen.js';
import {Rng} from '../sim/rng.js';
import {createSim} from '../sim/sim.js';
import {SPELLS} from '../sim/spells.js';
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
const retired=['jellyfish','piranha','shark','eel','eel_electric','eel_giant'];
check('active animal roster has 51 kinds/25 meshes/9 families and no water dependency',()=>{
 const animals=Object.values(FOES).filter(d=>!['humanoid','robot'].includes(d.cat));
 assert.equal(animals.length,51);assert.equal(new Set(animals.map(d=>d.mesh)).size,25);assert.equal(new Set(animals.map(d=>d.cat)).size,9);
 retired.forEach(k=>assert.equal(FOES[k],undefined));Object.values(FOES).forEach(d=>assert.ok(d.cat!=='aquatic'&&!d.flags.water));
 assert.equal(FOES.crocodile.cat,'reptile');assert.equal(FOES.crocodile_baby.cat,'reptile');
});
check('all floor bands select valid active enemies without water gating',()=>{
 for(const floor of [1,7,18,30,60,85,99,110,120]){const rng=new Rng(77+floor);for(let i=0;i<300;i++)assert.ok(FOES[pickFoeKind(rng,floor)]);}
});
check('generated floors have no flooded-room state or retired enemies and remain deterministic',()=>{
 for(let seed=1;seed<=8;seed++)for(const floor of [1,18,35,60,85,110]){
  const a=generateFloor(new Rng(seed),floor),b=generateFloor(new Rng(seed),floor);
  assert.ok(!('water' in a)&&!('waterSet' in a));assert.deepEqual(a.plan,b.plan);
  assert.deepEqual(a.foes,b.foes);a.foes.forEach(f=>assert.ok(FOES[f.kind]&&!retired.includes(f.kind)));
 }
});
function fresh(){const sim=createSim({seed:1410}),id=sim.start({race:'human',name:'Land roster QA'});return {sim,id};}
check('legacy saves drop retired foes/water fields while preserving land foes, rooms, doors, loot and player state',()=>{
 const {sim,id}=fresh(),save=sim.save(),f=save.world.floor,original=JSON.parse(JSON.stringify(f));
 f.water=[[2,2]];f.waterSet=['2,2'];f.foes.push(...retired.map((kind,i)=>({id:900+i,kind,x:2.5,z:2.5,hp:12,hpMax:12,anim:'idle',lastWater:[2.5,2.5]})));
 f.foes[0].lastWater=[4,4];
 const restored=createSim({seed:1});assert.equal(restored.start(null,save),id);
 const after=restored.save();assert.deepEqual(after.world.floor.foes,original.foes);
 for(const key of ['plan','traps','containers','caches','trader','grave','cleared','discovered'])assert.deepEqual(after.world.floor[key],original[key]);
 assert.deepEqual(after.world.players[0].ch,save.world.players[0].ch);assert.deepEqual(after.world.items,save.world.items);
 assert.ok(!('water' in after.world.floor)&&!('waterSet' in after.world.floor));assert.ok(after.world.floor.foes.every(f=>!('lastWater' in f)));
 assert.deepEqual(save.world.floor.foes[0].lastWater,[4,4]);assert.equal(save.world.floor.water.length,1,'loading must not mutate the supplied save');
 for(let i=0;i<60;i++)restored.tick();assert.ok(restored.snapshot(id).foes.every(f=>FOES[f.kind]));
});
check('legacy floor containing only retired foes restores and ticks without spawning replacements',()=>{
 const {sim,id}=fresh(),save=sim.save();save.world.floor.foes=retired.map((kind,i)=>({id:900+i,kind,x:2,z:2,hp:10}));
 const restored=createSim();restored.start(null,save);assert.equal(restored._world.floor.foes.length,0);restored.tick();assert.equal(restored.snapshot(id).foes.length,0);
});
check('ordinary saves round-trip and Viscus spells/water-pit traps remain usable',()=>{
 const {sim,id}=fresh(),save=sim.save(),restored=createSim();restored.start(null,save);
 assert.deepEqual(restored.save(),save);assert.equal(SPELLS.hydro_lance.school,'viscus');assert.equal(SPELLS.geyser.school,'viscus');
 let found=false;for(let seed=1;seed<40;seed++)if(generateFloor(new Rng(seed),30).traps.some(t=>t.id==='water_pit'))found=true;assert.ok(found);
 assert.ok(restored.snapshot(id).you);
});
console.log(count+' land roster regressions passed');
