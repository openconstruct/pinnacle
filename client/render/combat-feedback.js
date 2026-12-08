// Presentation only: never changes look commands, simulation time, or damage.
export class CombatFeedback {
  constructor(root = null, reducedMotion = () => false) {
    this.root = root; this.reducedMotion = reducedMotion;
    this.layers = root ? Object.fromEntries(['injury','poison','burn','reward','hit'].map(k => [k, root.querySelector(`[data-feedback="${k}"]`)])) : {};
    this.offset = {x:0,y:0,roll:0}; this.reset();
  }
  reset() {
    this.offset.x=this.offset.y=this.offset.roll=0;
    this.time=0; this.shake=0; this.injury=0; this.poisonTick=0; this.burnTick=0; this.reward=0; this.hit=0;
    for(const el of Object.values(this.layers)) if(el) el.style.opacity='0';
    if(this.root) this.root.hidden=true;
  }
  event(e, localId, you, shakeEnabled=true) {
    if(e.playerId!=null && e.playerId!==localId) return;
    const motion=shakeEnabled && !this.reducedMotion();
    if(e.t==='damage' && e.amount>0) {
      if(e.cause==='poison') this.poisonTick=Math.max(this.poisonTick,.24);
      else if(e.cause==='burn') this.burnTick=Math.max(this.burnTick,.26);
      else {
        this.injury=Math.max(this.injury,Math.min(.58,.22+e.amount/Math.max(10,you?.hpMax??20)));
        if(motion) this.shake=Math.max(this.shake,Math.min(.048,.012+e.amount/Math.max(10,you?.hpMax??20)*.08));
      }
    }
    if(e.t==='hit' && e.by===localId && e.amount>0 && ['melee','ranged','spell','spirit'].includes(e.source)) {
      this.hit=1;
      if(motion) this.shake=Math.max(this.shake,Math.min(.022,.006+e.amount*.0006));
    }
    // Kill events award XP to the party. A quiet rim acknowledges XP without
    // shaking everyone's camera for another player's killing blow.
    if(e.t==='kill') this.reward=Math.max(this.reward,.13);
    if(e.t==='levelup') this.reward=Math.max(this.reward,.28);
  }
  update(dt, you, visible=true, shakeEnabled=true) {
    dt=Math.max(0,Math.min(.1,dt)); this.time+=dt;
    const alive=you?.state==='alive', reduced=this.reducedMotion();
    if(!shakeEnabled || reduced || !visible || !alive) this.shake=0;
    this.shake*=Math.exp(-dt*15);
    if(this.shake<.0001) this.shake=0;
    const a=this.shake;
    // Coherent damped vibration replaces frame-random jitter; fixed cap and
    // max-combination keep simultaneous hits from accumulating camera drift.
    this.offset.x=Math.sin(this.time*79)*a*.45;
    this.offset.y=Math.sin(this.time*97+.7)*a*.32;
    this.offset.roll=Math.sin(this.time*67)*a*.14;
    this.injury*=Math.exp(-dt*10); this.poisonTick*=Math.exp(-dt*7); this.burnTick*=Math.exp(-dt*7); this.reward*=Math.exp(-dt*4); this.hit=Math.max(0,this.hit-dt*6.5);
    let poison=false,burn=false;
    if(alive) for(const s of you.buffs??[]) if(s.t>0 && s.power>0) { if(s.id==='poison') poison=true; if(s.id==='burn') burn=true; }
    const pulse=reduced?0:.025*Math.sin(this.time*2.8);
    this.paint('injury',this.injury);
    this.paint('poison',alive?Math.min(.38,(poison ? .16+pulse : 0)+this.poisonTick):0);
    this.paint('burn',alive?Math.min(.40,(burn ? .17-pulse : 0)+this.burnTick):0);
    this.paint('reward',this.reward); this.paint('hit',this.hit);
    if(this.layers.hit && !reduced) this.layers.hit.style.transform=`translate(-50%,-50%) scale(${(1+(1-this.hit)*.15).toFixed(3)})`;
    if(this.root) this.root.hidden=!visible || !you;
    return this.offset;
  }
  paint(name,value) {
    const el=this.layers[name]; if(el) el.style.opacity=value<.003?'0':value.toFixed(3);
  }
}
