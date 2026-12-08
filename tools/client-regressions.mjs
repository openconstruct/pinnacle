// Adapter/media lifecycle and rendering ownership tests without a GPU or network.
import assert from 'node:assert/strict';
import {createRemoteAdapter} from '../client/net/remoteadapter.js';
import {createLocalAdapter} from '../client/net/localadapter.js';
import {createMockAdapter} from '../client/net/mocksim.js';
import {MusicPlayer} from '../client/audio/music.js';
import {disposeObject,cloneMaterials} from '../client/render/dispose.js';
let passed=0;
async function check(name,fn){await fn();passed++;console.log('PASS '+name);}
const originals={performance:globalThis.performance,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
let time=1000,next=0;const timers=new Map(),frames=new Map(),store=new Map();
globalThis.performance={now:()=>time};
globalThis.setInterval=(fn,ms)=>{const id=++next;timers.set(id,{fn,ms});return id;};
globalThis.clearInterval=id=>timers.delete(id);
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.requestAnimationFrame=fn=>{const id=++next;frames.set(id,fn);return id;};
globalThis.cancelAnimationFrame=id=>frames.delete(id);
class Socket {constructor(){this.readyState=1;this.sent=[];Socket.last=this;}send(s){this.sent.push(JSON.parse(s));}close(){this.readyState=3;}receive(j){this.onmessage({data:JSON.stringify(j)});}}
globalThis.WebSocket=Socket;
const plan={w:20,h:20,walls:[],doors:[],spawn:[1,1]},you={id:1,pos:[1.5,0,1.5],yaw:0,pitch:0,vy:0,state:'alive',level:1,attrs:{},buffs:[]};
try{
 await check('remote batches motion, sends actions immediately, and predicts actual movement',()=>{const adapter=createRemoteAdapter({url:'ws://local',password:'p'}),ws=Socket.last;ws.onopen();let snap;adapter.onSnapshot(s=>snap=s);ws.receive({t:'welcome',you:1,token:'secret',plan,snap:{floor:1,tick:0,you,players:[],foes:[],projectiles:[]}});assert.ok(snap.you);adapter.command({move:[0,0,-1],look:{yaw:0,pitch:0},interact:true});assert.equal(ws.sent.at(-1).cmd.interact,true);assert.equal(ws.sent.at(-1).cmd.move[2],-1);const s=adapter.renderSnapshot(1/60);assert.ok(s.you.pos[2]>you.pos[2]);adapter.command({move:[0,0,0],block:false});const timer=[...timers.values()].find(t=>t.ms===50);timer.fn();assert.equal(ws.sent.at(-1).cmd.block,false);adapter.close();assert.equal(timers.size,0);});
 await check('remote consumes deltas and interpolates independent foe IDs',()=>{const adapter=createRemoteAdapter({url:'ws://local'}),ws=Socket.last;ws.receive({t:'welcome',you:1,plan,snap:{floor:1,you,players:[],foes:[{id:1,pos:[0,0,0],yaw:0},{id:2,pos:[10,0,0],yaw:0}],projectiles:[]}});const delta=x=>({t:'delta',d:{floor:1,tick:x,players:[you],foes:[{id:1,pos:[x,0,0],yaw:0},{id:2,pos:[10+x,0,0],yaw:0}],projectiles:[]}});time=1000;ws.receive(delta(0));time=1050;ws.receive(delta(1));time=1125;const s=adapter.renderSnapshot(0);assert.equal(s.foes[0].pos[0],.5);assert.equal(s.foes[1].pos[0],10.5);adapter.close();});
 await check('local and mock adapters cancel their frame loops on close',()=>{for(const create of [createLocalAdapter,createMockAdapter]){const adapter=create({race:'human',name:'test'});assert.equal(frames.size,1);adapter.close();assert.equal(frames.size,0);}assert.equal(timers.size,0);});
 await check('resumed solo runs deliver the saved floorplan to the renderer',()=>{
  const first=createLocalAdapter({race:'human',name:'Resume'}),saved=first.save();first.close();
  const resumed=createLocalAdapter(null,JSON.parse(JSON.stringify(saved))),events=[];
  resumed.onEvent(e=>events.push(e));
  assert.equal(events.filter(e=>e.t==='floorplan').length,1);
  assert.deepEqual(events.find(e=>e.t==='floorplan').plan,saved.world.floor.plan);
  resumed.close();assert.equal(frames.size,0);
 });
 await check('disposal preserves cached GLB resources and disposes owned resources once',()=>{const calls={geo:0,mat:0,tex:0,shared:0};const owned={geometry:{dispose:()=>calls.geo++},material:{userData:{},dispose:()=>calls.mat++,map:{isTexture:true,dispose:()=>calls.tex++}}};const shared={geometry:{userData:{sharedAsset:true},dispose:()=>calls.shared++},material:{userData:{sharedAsset:true},dispose:()=>calls.shared++}};disposeObject({traverse:cb=>[owned,owned,shared].forEach(cb)});assert.deepEqual(calls,{geo:1,mat:1,tex:1,shared:0});});
 await check('material clones do not retain shared ownership markers',()=>{const m={userData:{sharedAsset:true},clone(){return {...this,userData:{...this.userData}};}};const o={material:m};cloneMaterials({traverse:cb=>cb(o)});assert.notEqual(o.material,m);assert.equal(o.material.userData.sharedAsset,false);assert.equal(m.userData.sharedAsset,true);});
 class Media {constructor(){this.currentTime=0;this.duration=100;Media.list.push(this);}load(){}pause(){this.paused=true;}play(){this.started=true;return Promise.resolve();}removeAttribute(){}}Media.list=[];
 globalThis.window={Audio:Media};globalThis.document={addEventListener(){},removeEventListener(){}};
 const nodes=[];const ctx={resume:()=>Promise.resolve(),createMediaElementSource(){const n={connect(){},disconnect(){this.disconnected=true;}};nodes.push(n);return n;}};
 await check('streamed music accounts for loading time and cancels superseded loads',()=>{const music=new MusicPlayer();music.attach(ctx,{});time=10000;music.playFile('a.ogg',0,123);const a=Media.list.at(-1),oldStart=a.oncanplay;time=15000;a.oncanplay();assert.equal(a.currentTime,5);assert.ok(a.started);music.playFile('b.ogg');const b=Media.list.at(-1);oldStart();assert.ok(a.paused);assert.equal(b.started,undefined);b.oncanplay();assert.ok(b.started);music.stop();assert.ok(b.paused);assert.ok(nodes.every(n=>n.disconnected));});
 await check('music reports the current track identity once, without a decoded cache',()=>{const music=new MusicPlayer();music.attach(ctx,{});let ended;music.onEnded=(...a)=>ended=a;music.playFile('c.ogg',0,456);Media.list.at(-1).onended();assert.deepEqual(ended,['c.ogg',456]);assert.equal(music.playing,false);assert.equal(music.cache,undefined);});
}finally{Object.assign(globalThis,originals);}
console.log(`${passed} client regressions passed`);
