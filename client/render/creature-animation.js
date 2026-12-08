import * as THREE from 'three';

// Snapshot the displayed blend only when another transition interrupts it.
// A two-key pose clip preserves continuity without keeping old actions alive.
function displayedPose(rec) {
  const seen=new Set(),tracks=[],root=rec.mixer.getRoot();
  for(const clip of Object.values(rec.clips))for(const track of clip.tracks){
    if(seen.has(track.name))continue;seen.add(track.name);
    const values=new track.ValueBufferType(track.getValueSize());
    const binding=THREE.PropertyBinding.create(root,track.name);
    binding.getValue(values,0);binding.unbind();
    tracks.push(new track.constructor(track.name,[0,1],[...values,...values],track.getInterpolation()));
  }
  return new THREE.AnimationClip('interrupted-pose',1,tracks);
}
function discardPose(rec) {
  if(rec.poseClip){rec.mixer.uncacheClip(rec.poseClip);rec.poseClip=null;}
}

export function playClip(rec, want) {
  if (!rec.mixer || !rec.clips?.[want] || rec.playing === want) return;
  let previous = rec.action;
  if(rec.retiring){
    const pose=displayedPose(rec);
    rec.retiring.stop();previous?.stop();discardPose(rec);
    rec.poseClip=pose;
    previous=rec.mixer.clipAction(pose).play();
  }
  const action = rec.mixer.clipAction(rec.clips[want]);
  const looping = want === 'idle' || want === 'walk';
  action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
  action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  action.clampWhenFinished = !looping;
  if (looping) action.time = ((rec.seed || 0) % 1) * rec.clips[want].duration;
  const blend = want === 'attack' || want === 'hit' ? .055 : want === 'death' ? .09 : .14;
  action.play();
  if (previous && previous !== action) {
    action.crossFadeFrom(previous, blend, false);
    rec.retiring = previous;
    rec.retireAfter = blend;
  } else rec.retiring = null;
  rec.action = action;
  rec.playing = want;
}

export function advanceClips(rec, dt) {
  rec.mixer?.update(dt);
  if (rec.retiring && (rec.retireAfter -= dt) <= 0) {
    rec.retiring.stop();
    rec.retiring = null;
    discardPose(rec);
  }
}
