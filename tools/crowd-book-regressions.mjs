import assert from 'node:assert/strict';
import {createSim} from '../sim/sim.js';
import {FoeCrowd,foeBodyRadius,playerFoeGap} from '../sim/foe-crowd.js';
import {wallBlock} from '../sim/movement.js';
import {SPELLS} from '../sim/spells.js';
import {oppositeOf} from '../sim/schools.js';
import {makeSpellbook} from '../sim/items.js';
import {Rng} from '../sim/rng.js';
import {createRemoteAdapter} from '../client/net/remoteadapter.js';
let count=0;function check(name,fn){fn();count++;console.log('PASS '+name);}
function setup(){
 const sim=createSim({seed:20261011}),id=sim.start({race:'human',name:'QA'}),w=sim._world,p=w.player(id);
 const wallSet=new Set();for(let i=0;i<20;i++){wallSet.add(`${i},0`);wallSet.add(`${i},19`);wallSet.add(`0,${i}`);wallSet.add(`19,${i}`);}
 Object.assign(w.floor,{w:20,h:20,wallSet,doorMap:new Map(),foes:[],traps:[],trapMap:new Map()});
 p.x=10;p.z=12;p.ch.hp=p.ch.hpMax=1000000;return {sim,id,w,p};
}
const foe=(id,x,z,kind='wolf')=>({id,kind,x,z,yaw:0,hp:1000,hpMax:1000,statuses:[],state:'aggro',anim:'idle',atkCd:100});
check('live foes block approaching bodies and allow an overlapped body to escape',()=>{
 const a=foe(1,8,8),b=foe(2,8,8.8),crowd=new FoeCrowd([a,b]);
 assert.equal(crowd.blocks(a,8,8.15),true);assert.equal(crowd.blocks(a,8,7.9),false);
 b.z=8.1;crowd.update(b);assert.equal(crowd.blocks(a,8,7.95),false);assert.equal(crowd.blocks(a,8,8.04),true);
 b.hp=0;assert.equal(crowd.blocks(a,8,8.04),false);
});
check('an exact legacy stack spreads into separate bodies while chasing a player',()=>{
 const {sim,w}=setup();w.floor.foes=Array.from({length:12},(_,i)=>foe(i+1,10,7));
 for(let i=0;i<180;i++)sim.tick();let min=Infinity;
 for(const a of w.floor.foes)for(const b of w.floor.foes)if(a.id<b.id){const d=Math.hypot(a.x-b.x,a.z-b.z);min=Math.min(min,d);assert.ok(d>=foeBodyRadius(a)+foeBodyRadius(b)+.035,`${a.id}/${b.id} overlap: ${d}`);}
 assert.ok(min>.7);assert.ok(new Set(w.floor.foes.map(f=>Math.round(f.x))).size>=3);
});
check('crowd queues within a narrow doorway and never crosses rock or a closed door',()=>{
 const {sim,w,p}=setup();for(let z=1;z<19;z++)for(let x=1;x<19;x++)if(x!==10)w.floor.wallSet.add(`${x},${z}`);
 w.floor.doorMap.set('10,10',{open:false});p.x=10.5;p.z=14.5;
 w.floor.foes=Array.from({length:6},(_,i)=>foe(i+1,10.5,3+i*.8));
 for(let i=0;i<120;i++)sim.tick();for(const f of w.floor.foes){assert.equal(wallBlock(w.floor,f.x,f.z),false);assert.ok(f.z<10);assert.ok(f.x>10.3&&f.x<10.7);}
 for(let i=0;i<5;i++)assert.ok(Math.hypot(w.floor.foes[i+1].x-w.floor.foes[i].x,w.floor.foes[i+1].z-w.floor.foes[i].z)>.72,JSON.stringify(w.floor.foes.map(f=>[f.id,f.x,f.z])));
});
check('front-row bodies occlude rear-row melee; rooted bodies stay in place',()=>{
 const {w,p}=setup(),front=foe(1,10,11.3),back=foe(2,10,10.65);front.statuses=[{id:'rooted',dur:10}];
 w.floor.foes=[front,back];w._crowd=new FoeCrowd(w.floor.foes);assert.equal(w._crowd.blocksLane(back,p),true);assert.equal(w._crowd.blocksLane(front,p),false);
 const before=[front.x,front.z];w._crowd.settle(w);assert.deepEqual([front.x,front.z],before);
 w.tickFoe(back,1/60);assert.notEqual(back.anim,'attack');
});
check('player movement and crowd pressure keep enemy bodies out of the camera, while allowing escape',()=>{
 for(const kind of ['wolf','crocodile','crew_husk']){const {sim,id,w,p}=setup(),f=foe(1,10,13.8,kind);w.floor.foes=[f];sim.command(id,{move:[0,0,-1],look:{yaw:0,pitch:0}});for(let i=0;i<120;i++)sim.tick();
 assert.ok(Math.hypot(f.x-p.x,f.z-p.z)>=playerFoeGap(f,p)-.02);
 const before=p.z;sim.command(id,{move:[0,0,1]});for(let i=0;i<20;i++)sim.tick();assert.ok(p.z<before-.1);
 f.x=p.x;f.z=p.z;sim.command(id,{move:[0,0,0]});for(let i=0;i<30;i++)sim.tick();assert.ok(Math.hypot(f.x-p.x,f.z-p.z)>=playerFoeGap(f,p)-.02);}
});
check('crowd relaxation is deterministic and consumes no gameplay randomness',()=>{
 const positions=[];for(let run=0;run<2;run++){const {w}=setup();const rng=JSON.stringify(w.rng),fs=Array.from({length:8},(_,i)=>foe(i+1,8,8)),crowd=new FoeCrowd(fs);for(let i=0;i<20;i++)crowd.settle(w);assert.equal(JSON.stringify(w.rng),rng);positions.push(fs.map(f=>[f.x,f.z]));}assert.deepEqual(positions[0],positions[1]);
});
function bookFor(p,school){const book=makeSpellbook(new Rng(2),1),entries=Object.entries(SPELLS);book.school=school??entries.find(([id,s])=>s.school!==oppositeOf(p.ch.birth)&&!p.knownSpells.includes(id))[1].school;book.spell=(entries.find(([id,s])=>s.school===book.school&&!p.knownSpells.includes(id))??entries.find(([id,s])=>s.school===book.school))[0];return book;}
check('pickup retains the complete spellbook until an explicit read, which learns and consumes it once',()=>{
 const {sim,id,w,p}=setup(),book=bookFor(p);Object.assign(book,{x:p.x,z:p.z,owner:id});w.items=[book];sim.command(id,{interact:true});
 assert.ok(sim.snapshot(id).you.inventory.some(i=>i.id===book.id));assert.equal(sim.snapshot(id).you.inventory.find(i=>i.id===book.id).dur,null);assert.equal(sim.snapshot(id).you.inventory.find(i=>i.id===book.id).durMax,null);assert.ok(!p.knownSpells.includes(book.spell));assert.equal(w.items.length,0);
 const saved=sim.save(),restored=createSim();restored.start(null,JSON.parse(JSON.stringify(saved)));assert.ok(restored.snapshot(id).you.inventory.some(i=>i.id===book.id));
 sim.command(id,{read:{itemId:book.id}});assert.ok(p.knownSpells.includes(book.spell));assert.ok(!p.ch.inventory.includes(book));const n=p.knownSpells.length;sim.command(id,{read:{itemId:book.id}});assert.equal(p.knownSpells.length,n);
});
check('opposing and already-known books remain in inventory; foreign IDs cannot be read',()=>{
 const {sim,id,p}=setup(),bad=bookFor(p,oppositeOf(p.ch.birth)),known=bookFor(p);p.knownSpells.push(known.spell);p.ch.inventory.push(bad,known);
 sim.command(id,{read:{itemId:bad.id}});sim.command(id,{read:{itemId:known.id}});sim.command(id,{read:{itemId:999999999}});assert.ok(p.ch.inventory.includes(bad)&&p.ch.inventory.includes(known),JSON.stringify({bad,known,spells:p.knownSpells,inventory:p.ch.inventory}));assert.ok(!p.knownSpells.includes(bad.spell));
});
check('a full bag leaves a book on the ground, with its identity and ownership intact',()=>{
 const {sim,id,w,p}=setup(),book=bookFor(p);Object.assign(book,{x:p.x,z:p.z,owner:id});w.items=[book];while(w.bagUsed(p)<35)p.ch.inventory.push({id:1000+p.ch.inventory.length,kind:'scroll'});sim.command(id,{interact:true});assert.equal(w.items[0],book);assert.ok(!p.ch.inventory.includes(book));
});
check('remote read commands are sent immediately without a movement command',()=>{
 const socket={readyState:1,sent:[],send(v){this.sent.push(JSON.parse(v));},close(){}},adapter=createRemoteAdapter({url:'ws://test',socket});adapter.command({read:{itemId:123}});assert.equal(socket.sent.length,1);assert.deepEqual(socket.sent[0].cmd.read,{itemId:123});adapter.close();
});
const {register}=await import('node:module');register('./three-loader.mjs',import.meta.url);globalThis.Image=class{};
const {Panels}=await import('../client/ui/panels.js'),{foeVariant}=await import('../client/render/assets.js'),{FOES}=await import('../sim/foes.js'),fs=await import('node:fs');
check('inventory keeps unchanged buttons alive, then updates after reading a book',()=>{
 const {sim,id,p}=setup(),book=bookFor(p);p.ch.inventory.push(book);let writes=0,html='',click;
 const button={dataset:{read:String(book.id)},addEventListener(type,fn){if(type==='click')click=fn;}};
 const panel={get innerHTML(){return html;},set innerHTML(value){writes++;html=value;},querySelectorAll(sel){return sel==='[data-read]'&&html.includes('data-read=')?[button]:[];}};
 const ui={panel,panelScreen:{classList:{add(){},remove(){}}}},panels=new Panels(ui,cmd=>sim.command(id,cmd));panels.open='inv';panels.selItem=book.id;
 for(let i=0;i<20;i++){const snap=sim.snapshot(id);panels.render(snap,{snap});}
 assert.equal(writes,1);assert.ok(html.includes('Read &amp; learn spell'));assert.ok(!html.includes('NaN'));assert.equal(typeof click,'function');click();
 const snap=sim.snapshot(id);panels.render(snap,{snap});assert.equal(writes,2);assert.ok(!html.includes('data-read='));assert.ok(p.knownSpells.includes(book.spell));
});
check('every animal/robot variant resolves to its shipped mesh, including giant beetles',()=>{
 for(const [kind,def] of Object.entries(FOES)){if(def.cat==='humanoid')continue;const base=foeVariant(kind).base;assert.equal(base,def.mesh,kind);assert.ok(fs.existsSync(new URL('../art/mesh/mesh_foe_'+base+'.glb',import.meta.url)),kind);}
});
console.log(`${count} crowd/book regressions passed`);
