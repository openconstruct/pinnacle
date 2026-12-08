// Formant-shaped creature calls: intentionally stylized, not sampled recordings.
const profiles = {
 canine: [115, [430, 1050, 2400], .34, 28, .35],
 feline: [210, [620, 1450, 2700], .42, 19, .18],
 primate: [95, [360, 820, 1900], .40, 23, .30],
 monkey: [420, [900, 1750, 3200], .26, 15, .22],
 horse: [290, [680, 1200, 2600], .64, 7, .16],
 bird: [570, [1100, 2200, 3400], .23, 36, .30],
 small: [1100, [1700, 2900, 4200], .13, 21, .10],
 reptile: [72, [350, 1400, 3100], .42, 17, .80],
 insect: [175, [700, 2100, 3800], .20, 42, .55],
};
const families = {dog:'canine',wolf:'canine',fox:'canine',jackal:'canine',cat:'feline',tiger:'feline',jaguar:'feline',ape:'primate',monkey:'monkey',horse:'horse',raven:'bird',bat:'small',rat:'small',snake:'reptile',cobra:'reptile',crocodile:'reptile',newt:'reptile',gecko:'reptile',iguana:'reptile',bee:'insect',ant:'insect',spider:'insect',scorpion:'insect',centipede:'insect',beetle:'insect',giantbeetle:'insect'};
export function animalProfile(kind) { return profiles[families[String(kind).split('_')[0]]] ?? null; }
export function voicePlacement(pos, you) {
 const dx=pos[0]-you.pos[0], dz=pos[2]-you.pos[2], d=Math.hypot(dx,dz);
 return {gain:Math.max(0,1-d/20)**2, pan:d<.01?0:Math.max(-1,Math.min(1,(-dx*Math.cos(you.yaw||0)+dz*Math.sin(you.yaw||0))/d))};
}
export class AnimalVoices {
 constructor(audio) {this.audio=audio;this.active=0;this.previous=new Map();this.nextAmbient=0;this.floor=null;this.serial=0;}
 play(kind,mood,pos,you,seed=0) {
  const a=this.audio,c=a.ctx,p=animalProfile(kind);
  if(!c||a.muted||!p||this.active>=4)return false;
  const space=voicePlacement(pos,you);if(space.gain<.015)return false;
  const [base,formants,length,flutter,breath]=p;
  const variation=1+Math.sin(seed*12.9898+this.serial++*2.1)*.055;
  const pitch=base*variation*(/giant|large|queen/.test(kind)?.8:/baby|kitten|little/.test(kind)?1.3:1);
  const dur=length*(mood==='death'?1.65:mood==='hurt'?.65:1),t=c.currentTime,end=t+dur;
  const nodes=[],make=method=>{const n=c[method]();nodes.push(n);return n;};
  const out=make('createGain'),pan=make('createStereoPanner');pan.pan.value=space.pan;
  const level=(mood==='idle'?.12:.22)*space.gain;
  out.gain.setValueAtTime(.0001,t);out.gain.linearRampToValueAtTime(level,t+.018);
  out.gain.setValueAtTime(level*.7,t+dur*.45);out.gain.exponentialRampToValueAtTime(.0001,end);
  out.connect(pan).connect(a.sfx);
  const source=make('createOscillator');source.type='sawtooth';
  source.frequency.setValueAtTime(pitch*(mood==='hurt'?1.65:.85),t);
  source.frequency.exponentialRampToValueAtTime(pitch*(mood==='attack'?1.45:1.18),t+dur*.20);
  source.frequency.exponentialRampToValueAtTime(Math.max(30,pitch*(mood==='death'?.35:.72)),end);
  const wobble=make('createOscillator'),depth=make('createGain');wobble.frequency.value=flutter;depth.gain.value=pitch*.055;wobble.connect(depth).connect(source.frequency);
  const throat=make('createGain');throat.gain.value=1;
  source.connect(throat);
  for(let i=0;i<3;i++){
   const f=make('createBiquadFilter'),g=make('createGain');f.type='bandpass';f.Q.value=5+i*2;g.gain.value=[.65,.28,.12][i];
   f.frequency.setValueAtTime(formants[i]*.8,t);f.frequency.linearRampToValueAtTime(formants[i]*(mood==='attack'?1.25:1),t+dur*.3);f.frequency.linearRampToValueAtTime(formants[i]*.72,end);
   throat.connect(f).connect(g).connect(out);
  }
  const noise=make('createBufferSource'),filter=make('createBiquadFilter'),ng=make('createGain');
  a.noiseBuf??=a.noiseBuffer(4);noise.buffer=a.noiseBuf;noise.loop=true;filter.type='bandpass';filter.frequency.value=formants[1];filter.Q.value=.8;ng.gain.value=breath;
  noise.connect(filter).connect(ng).connect(out);
  this.active++;
  source.onended=()=>{for(const n of nodes)n.disconnect();this.active--;};
  source.start(t);wobble.start(t);noise.start(t,(seed%17)/5);source.stop(end+.025);wobble.stop(end);noise.stop(end);
  return true;
 }
 frame(snap,now) {
  if(this.floor!==snap.floor){this.previous.clear();this.floor=snap.floor;this.nextAmbient=now+3000;}
  const next=new Map(),near=[];
  for(const f of snap.foes??[]){
   if(!animalProfile(f.kind))continue;
   const old=this.previous.get(f.id),rec={hp:f.hp,anim:f.anim,next:old?.next??0};next.set(f.id,rec);
   const mood=old&&old.hp>0&&f.hp<=0?'death':old&&f.hp>0&&f.hp<old.hp?'hurt':old&&f.hp>0&&f.anim==='attack'&&old.anim!=='attack'?'attack':null;
   if(mood&&(now>=rec.next||mood==='death')&&this.play(f.kind,mood,f.pos,snap.you,f.id))rec.next=now+650;
   if(f.hp>0&&voicePlacement(f.pos,snap.you).gain>.06)near.push(f);
  }
  this.previous=next;
  if(now>=this.nextAmbient){
   if(near.length){const f=near[Math.floor(this.serial%near.length)];if(now>=(next.get(f.id)?.next??0))this.play(f.kind,'idle',f.pos,snap.you,f.id);}
   this.nextAmbient=now+4500+(this.serial%4)*1100;
  }
 }
}
