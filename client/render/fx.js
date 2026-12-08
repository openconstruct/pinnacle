import {ImpactPool,EFFECT_STYLE} from './impact-pool.js';
import { removeObject } from "./dispose.js";
// client/render/fx.js — particle pool + buff rings + screen-space floaters (P4/P6).
// One shader particle pool (≤600) plus two persistent impact instance batches (≤24). Buff auras
// (flame shield, ancestor orb, tidal ring, regen motes) read the snapshot buff list.
// The flame-shield ring uses the radius the sim sends with the auraBurn buff.

import * as THREE from "three";
import { SCHOOL_HUE } from "./assets.js";

const MAX = 600;

export class FX {
  constructor(scene,{random=Math.random}={}) {
    this.scene = scene;this.random=random;
    this.free = Array.from({length: MAX}, () => ({}));
    this.parts = []; // {x,y,z,vx,vy,vz,life,maxLife,size,r,g,b}
    const geo = new THREE.BufferGeometry();
    this.posArr = new Float32Array(MAX * 3);
    this.colArr = new Float32Array(MAX * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(this.posArr, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colArr, 3));
    this.sizeArr=new Float32Array(MAX);this.fadeArr=new Float32Array(MAX);
    geo.setAttribute('size',new THREE.BufferAttribute(this.sizeArr,1));
    geo.setAttribute('fade',new THREE.BufferAttribute(this.fadeArr,1));
    this.kindArr=new Float32Array(MAX);this.spinArr=new Float32Array(MAX);
    geo.setAttribute('kind',new THREE.BufferAttribute(this.kindArr,1));geo.setAttribute('spin',new THREE.BufferAttribute(this.spinArr,1));
    geo.setDrawRange(0,0);
    this.points = new THREE.Points(geo,new THREE.ShaderMaterial({
      uniforms:{viewport:{value:720}},vertexColors:true,transparent:true,blending:THREE.NormalBlending,depthWrite:false,
      vertexShader:`attribute float size;attribute float fade;attribute float kind;attribute float spin;uniform float viewport;varying vec3 hue;varying float alpha;varying float style;varying float turn;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(size*viewport*projectionMatrix[1][1]/max(.1,-p.z),1.,64.);hue=color;alpha=fade;style=kind;turn=spin;}`,
      fragmentShader:`varying vec3 hue;varying float alpha;varying float style;varying float turn;void main(){vec2 p=gl_PointCoord*2.-1.;vec2 q=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*p;float d=dot(q,q);if(d>1.)discard;float soft=pow(1.-d,2.),shape=soft,glow=.8;
if(style<.5){shape=step(abs(q.x)+abs(q.y)*.7,.83)*.85;glow=.65+q.x*.25;}
else if(style<1.5){shape=pow(max(0.,1.-dot(q*vec2(1.5,.85),q*vec2(1.5,.85))),1.6);glow=1.1+pow(max(0.,1.-length(q-vec2(-.2,.3))*3.),5.)*5.;}
else if(style<2.5){shape=soft*exp(-abs(q.y)*6.);glow=1.25;}
else if(style<3.5){shape=pow(max(0.,1.-abs(q.x)*3.-abs(q.y)*.65),1.4);glow=3.5;}
else if(style<4.5){shape=soft*(.5+.5*sin(q.y*10.+turn));glow=2.;}
else if(style<5.5){shape=pow(max(0.,1.-abs(q.x)*1.8-abs(q.y)),.7);glow=.9+q.x*.15;}
else if(style<6.5){shape=soft*.45;glow=.72;}
else{shape=pow(max(0.,1.-dot(q*vec2(1.4,.8),q*vec2(1.4,.8))),1.3);glow=.75;}
if(shape*alpha<.003)discard;gl_FragColor=vec4(hue*glow,shape*alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`
    }));
    this.impactPool=new ImpactPool(scene);this.impacts=this.impactPool.active;this.effectColor=new THREE.Color();
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.rings = new Map(); // buffId -> mesh (flame shield / tidal / ancestor handled below)
    this.orb = null; this.orbAngle = 0; this.lastMote = -Infinity;
  }

  hex(school) { return typeof school === "number" ? school : (SCHOOL_HUE[school] ?? 0xffffff); }

  burst(pos,school,n=14,speed=3,up=2,style=EFFECT_STYLE[school]??EFFECT_STYLE.dust){
    const c=this.effectColor.set(this.hex(school));
    for(let i=0;i<n&&this.free.length;i++){
      const a=this.random()*Math.PI*2,v=speed*(.25+this.random()*.75),life=.25+this.random()*.65;
      const particle=this.free.pop();Object.assign(particle,{x:pos[0],y:pos[1]??1,z:pos[2],vx:Math.cos(a)*v,vy:(this.random()-.08)*up,vz:Math.sin(a)*v,life,maxLife:life,size:.018+this.random()*(style===6?.11:style===2?.085:.045),gravity:style===2||style===4?-.4:style===3?-.8:style===6?.2:5,style,spin:this.random()*Math.PI*2,r:c.r,g:c.g,b:c.b});this.parts.push(particle);
    }
  }

  impact(pos,school='ballista',cast=false,periodic=false){
    const style=EFFECT_STYLE[school]??EFFECT_STYLE.dust;
    this.impactPool.spawn(pos,this.effectColor.set(school==='dust'?0x8c806f:this.hex(school)),style,cast,periodic);
  }

  event(e,snap){
    if(e.t==='fx'&&e.pos){
      if(e.amount!=null&&e.amount<=0)return;
      const cast=e.kind?.endsWith('_projectile')||e.kind==='projectile';
      const sourceSchool={spirit:'pneuma',orb:'pneuma',aura:'plasma',retaliate:'plasma'}[e.source];
      const kindSchool=e.kind?.replace('_projectile','');
      const school=e.school??sourceSchool??(e.kind==='heal'?'vita':EFFECT_STYLE[kindSchool]!=null?kindSchool:e.source?'dust':'ballista');
      const periodic=['orb','aura','dot'].includes(e.source),n=cast?12:periodic?7:school==='dust'?10:24;
      this.burst(e.pos,school==='dust'?0x8c806f:school,n,cast?.65:periodic?.65:2,cast?.65:periodic?.6:2.2,EFFECT_STYLE[school]??EFFECT_STYLE.dust);
      this.impact(e.pos,school,cast,periodic);
    }else if(e.t==='hit'&&e.pos&&e.amount>0&&!e.school&&(!e.source||['melee','ranged'].includes(e.source))){
      this.burst(e.pos,0x963b25,6+Math.min(10,e.amount),1.2,1.2,EFFECT_STYLE.blood);
    }else if(e.t==='kill'&&e.pos){
      this.burst(e.pos,0x85271d,24,1.8,1.8,EFFECT_STYLE.blood);this.burst([e.pos[0],.12,e.pos[2]],0x8a8478,18,.8,.6,EFFECT_STYLE.dust);
    }
  }

  // buff auras around the player, from snapshot buffs + level
  auras(you, t) {
    const want = new Set((you?.buffs ?? []).map((b) => b.id));
    // flame shield → orange ring at the sim's own radius (sent with the buff)
    const aura = (you?.buffs ?? []).find((b) => b.id === "auraBurn");
    this.ring("auraBurn", !!aura, 0xff7a29, aura?.radius ?? 2, t, you);
    this.ring("tidalCycle", want.has("tidalCycle") || want.has("tidal"), 0x2fa3c7, 2.2, t, you);
    // ancestor orb → violet sphere orbiting the player
    const orbOn = want.has("spiritOrb") || want.has("ancestor");
    if (orbOn && you) {
      if (!this.orb) {
        this.orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xb48cff, transparent: true, opacity: 0.9 }));
        this.scene.add(this.orb);
      }
      this.orbAngle = t * 2.7;
      this.orb.position.set(
        you.pos[0] + Math.sin(this.orbAngle) * 1.6, 1.2, you.pos[2] + Math.cos(this.orbAngle) * 1.6);
      this.orb.visible = true;
    } else if (this.orb) this.orb.visible = false;
    // regen → rising green motes
    if ((want.has("regen") || want.has("regeneration")) && you && this.parts.length < MAX - 4 && t - this.lastMote >= 1 / 30) {
      this.lastMote = t;
      const c = new THREE.Color(0x7fd75a);
      const particle = this.free.pop();
      Object.assign(particle, {
        x: you.pos[0] + (this.random() - 0.5), y: 0.3, z: you.pos[2] + (this.random() - 0.5),
        vx: 0, vy: 1.2, vz: 0, life: 1.2, maxLife: 1.2, size:.04, style:EFFECT_STYLE.vita, spin:0, gravity:-.12, r: c.r, g: c.g, b: c.b,
      });
      this.parts.push(particle);
    }
    for (const [id, m] of [...this.rings]) {
      if (!want.has(id) && id !== "tidal" && !((id === "tidalCycle") && want.has("tidal"))) {
        if (id === "auraBurn" && !want.has("auraBurn")) { removeObject(this.scene, m); this.rings.delete(id); }
        if (id === "tidalCycle" && !want.has("tidalCycle") && !want.has("tidal")) { removeObject(this.scene, m); this.rings.delete(id); }
      }
    }
  }

  ring(id, on, color, radius, t, you) {
    if (!on || !you) return;
    let m = this.rings.get(id);
    if (!m) {
      m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      this.scene.add(m);
      this.rings.set(id, m);
    }
    m.position.set(you.pos[0], 0.06, you.pos[2]);
    const pulse = 1 + Math.sin(t * 4) * 0.05;
    m.scale.setScalar(radius * pulse);
    m.material.opacity = 0.5 + Math.sin(t * 4) * 0.15;
  }

  update(dt,camera,renderHeight=typeof window==='undefined'?720:window.innerHeight){
    this.points.material.uniforms.viewport.value=Math.max(1,renderHeight);
    for(const p of this.parts){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vy-=(p.gravity??-.2)*dt;if(p.y<.02){p.y=.02;p.vy*=-.2;p.vx*=.8;p.vz*=.8;}}
    for(let i=this.parts.length-1;i>=0;i--)if(this.parts[i].life<=0){this.free.push(this.parts[i]);this.parts[i]=this.parts[this.parts.length-1];this.parts.pop();}
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i],k=Math.max(0,p.life/p.maxLife);const j=i*3;this.posArr[j]=p.x;this.posArr[j+1]=p.y;this.posArr[j+2]=p.z;this.colArr[j]=p.r;this.colArr[j+1]=p.g;this.colArr[j+2]=p.b;this.kindArr[i]=p.style??6;this.spinArr[i]=(p.spin??0)+(1-k)*(p.style===5?5:1);this.sizeArr[i]=(p.size??.045)*(p.style===6?1.5-k*.8:.5+k*.5);this.fadeArr[i]=Math.min(1,(1-k)*8)*k*k;
    }
    this.points.geometry.setDrawRange(0,this.parts.length);for(const a of Object.values(this.points.geometry.attributes))a.needsUpdate=true;
    this.impactPool.update(dt,camera);
  }

  clear(){
    this.impactPool.clear();this.free.push(...this.parts);this.parts.length=0;this.points.geometry.setDrawRange(0,0);
    for(const m of this.rings.values())removeObject(this.scene,m);this.rings.clear();
    if(this.orb)removeObject(this.scene,this.orb);this.orb=null;this.lastMote=-Infinity;
  }
  dispose(){this.clear();this.impactPool.dispose();removeObject(this.scene,this.points);}

  // world-anchored floating damage numbers → DOM (#floaters), projected by camera
  floater(text, worldPos, camera, hurt = false) {
    const v = new THREE.Vector3(worldPos[0], (worldPos[1] ?? 1) + 0.4, worldPos[2]).project(camera);
    if (v.z > 1) return;
    const el = document.createElement("div");
    el.className = "floater";
    el.textContent = text;
    el.style.color = hurt ? "#ff6a5a" : "#ffd76a";
    const container = document.getElementById("floaters");
    const { width, height } = container.getBoundingClientRect();
    el.style.left = `${(v.x * 0.5 + 0.5) * width}px`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * height}px`;
    container.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = "translateY(-40px)";
      el.style.opacity = "0";
    });
    setTimeout(() => el.remove(), 1100);
  }
}

export default FX;
