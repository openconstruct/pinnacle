import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./three-loader.mjs', import.meta.url);
const THREE = await import('three');
const {playClip, advanceClips} = await import('../client/render/creature-animation.js');
const root = new THREE.Object3D();
const clips = Object.fromEntries(['idle','walk','attack','hit','death'].map((name,i) =>
  [name,new THREE.AnimationClip(name,1,[new THREE.NumberKeyframeTrack('.position[x]',[0,1],[i*2,i*2+1])])]));
const rec = {mixer:new THREE.AnimationMixer(root),clips,seed:.37};
playClip(rec,'idle'); advanceClips(rec,.02);
const before = root.position.x;
playClip(rec,'walk'); advanceClips(rec,0);
assert.ok(Math.abs(root.position.x-before)<1e-6,'transition must start at the displayed pose');
advanceClips(rec,.07);
assert.ok(root.position.x>before&&root.position.x<2.5,'locomotion passes through an intermediate pose');
advanceClips(rec,.08);
assert.equal(rec.retiring,null);assert.equal(rec.mixer.stats.actions.inUse,1);
console.log('PASS locomotion blends without snapping and retires the old action');
for(let i=0;i<120;i++) {
 const displayed=root.position.x;
 playClip(rec,['idle','walk','attack','hit'][i%4]);advanceClips(rec,0);
 assert.ok(Math.abs(root.position.x-displayed)<1e-5,'interrupted blend preserves the displayed pose');
 advanceClips(rec,.01);assert.ok(rec.mixer.stats.actions.inUse<=2);
 assert.ok(rec.mixer.stats.actions.total<=6,'temporary pose actions cannot accumulate');
}
advanceClips(rec,.2);assert.equal(rec.mixer.stats.actions.inUse,1);
assert.equal(rec.poseClip,null);
console.log('PASS 120 interrupted blends stay continuous and bounded; temporary poses retire');
playClip(rec,'attack');advanceClips(rec,1.2);assert.equal(root.position.x,5);
playClip(rec,'idle');advanceClips(rec,.2);playClip(rec,'attack');advanceClips(rec,.06);
assert.ok(root.position.x<4.1,'repeated attack restarts from its wind-up');
console.log('PASS repeated attacks restart and finished one-shots hold until the next state');
playClip(rec,'death');advanceClips(rec,1.2);assert.equal(root.position.x,9);advanceClips(rec,2);assert.equal(root.position.x,9);
assert.equal(rec.mixer.stats.actions.inUse,1);
console.log('PASS death holds its final pose');
const other={mixer:new THREE.AnimationMixer(new THREE.Object3D()),clips,seed:.81};
playClip(other,'idle');assert.notEqual(rec.action.time,other.action.time);
const playing=other.action;playClip(other,'missing');assert.equal(other.action,playing);
console.log('PASS individual loop phases and missing-clip fallback');
