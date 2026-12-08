// Keep every graphics stage active while fitting its pixel work to a 60 Hz
// budget. Hysteresis and a two-second window avoid resolution flicker. The HUD
// and output canvas retain native resolution; no gameplay time is discarded.
export class FrameBudget {
  constructor(){this.scale=1;this.enabled=true;this.elapsed=0;this.frames=0;this.warmup=3;}
  sample(dt){
    if(!this.enabled||!Number.isFinite(dt)||dt<=0||dt>.25)return false;
    if(this.warmup>0){this.warmup-=dt;return false;}
    this.elapsed+=dt;this.frames++;
    if(this.elapsed<2)return false;
    const mean=this.elapsed/this.frames;this.elapsed=0;this.frames=0;
    // A small timer tolerance prevents unnecessary downscaling on a steady
    // 60 Hz display. Faster hardware keeps its full native image.
    const next=mean>.0169?Math.max(.65,this.scale-.08):mean<1/80?Math.min(1,this.scale+.04):this.scale;
    if(Math.abs(next-this.scale)<.001)return false;
    this.scale=Math.round(next*100)/100;return true;
  }
  reset(){this.elapsed=0;this.frames=0;this.warmup=3;}
}
