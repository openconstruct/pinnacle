// Two persistent instanced quad batches: camera-facing energy and floor residue.
// Spell traffic changes instance data, never the number of GPU resources.
import * as THREE from 'three';
import {removeObject} from './dispose.js';
export const IMPACT_CAPACITY=24;
export const EFFECT_STYLE=Object.freeze({ballista:0,viscus:1,miasma:2,plasma:3,pneuma:4,vita:5,dust:6,blood:7});
const vertexShader=`attribute vec4 effectInfo;attribute vec3 effectHue;varying vec4 info;varying vec3 hue;varying vec2 p;
void main(){info=effectInfo;hue=effectHue;p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const fragmentShader=`uniform float surface;varying vec4 info;varying vec3 hue;varying vec2 p;
float line(float d,float width){return 1.-smoothstep(width,width+max(fwidth(d),.003),abs(d));}
float arc(float r,float a,float radius,float turn,float width){return line(r-radius,width)*smoothstep(-.15,.6,sin(a+turn));}
void main(){float age=clamp(info.x,0.,1.),style=info.y,casting=info.z,seed=info.w;
float r=length(p),a=atan(p.y,p.x+.00001),fade=pow(1.-age,1.6),radius=.15+sqrt(age)*.55;
if(r>1.)discard;
float shape=0.,glow=1.;
if(style<.5){
 // Stone: short angular fractures and a low dust skirt, no luminous fireball.
 float crack=pow(max(0.,cos(a*7.+seed)),24.)*line(r-radius*.8,.12)*(1.-r);
 shape=surface>.5 ? crack*.25+pow(max(0.,1.-r),3.)*.12 : crack*.5+pow(max(0.,1.-r*1.6),3.)*.22;
 glow=.72;
}else if(style<1.5){
 // Water: thin concentric ripples and a broken crown of splash droplets.
 float ripples=line(r-radius,.018)+line(r-radius*.65,.012)*.40;
 float crown=pow(max(0.,cos(a*11.+seed)),18.)*line(r-radius*(1.+.16*sin(a*5.)),.075);
 shape=surface>.5 ? ripples*.48 : crown*.65+ripples*.24;
 glow=4.0;
}else if(style<2.5){
 // Air: offset crescent cuts with an open, readable centre.
 shape=arc(r,a,radius,age*5.+seed,.022)+arc(r,a,radius*.65,-age*6.+seed+2.,.018)*.65;
 shape*=surface>.5?.20:.68;glow=2.4;
}else if(style<3.5){
 // Fire: rising tongues and a brief hot nucleus, rather than a white disc.
 float x=p.x+sin(p.y*9.-age*10.+seed)*(.03+age*.05);
 float plume=pow(max(0.,1.-abs(x)/max(.05,.26-(p.y+.3)*.14)),2.)*smoothstep(-.75,-.25,p.y)*(1.-smoothstep(.1,.9,p.y));
 float tongues=pow(max(0.,sin(a*9.+r*18.-age*7.+seed)),9.)*exp(-r*3.);
 shape=surface>.5 ? line(r-radius,.032)*.22 : plume*.70+tongues*.46+pow(max(0.,1.-r*3.),4.)*max(0.,1.-age*7.);
 glow=4.5;
}else if(style<4.5){
 // Spirit: orbiting broken seals and a three-lobed spectral knot.
 float seal=line(r-radius,.016)*smoothstep(-.5,.1,sin(a*3.+age*4.+seed));
 float knot=line(r-(.26+.07*sin(a*3.-age*5.)),.014)*.65;
 shape=(seal+knot)*(surface>.5?.18:.72);glow=3.0;
}else if(style<5.5){
 // Growth: five pointed leaves unfolding from a small central seed.
 float petal=pow(max(0.,cos(a*5.-age*1.7+seed)),6.);
 shape=line(r-(.18+petal*.38)*(.45+age*.6),.035)*petal;
 shape*=surface>.5?.25:.85;glow=2.1;
}else{
 shape=pow(max(0.,1.-r),3.)*.3;glow=.6;
}
float alpha=min(.82,shape*fade*(casting>.5?.48:1.));
if(alpha<.003)discard;
gl_FragColor=vec4(hue*glow,alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const farFirst=(a,b)=>b.distance-a.distance;
const FLOOR_ROTATION=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
export class ImpactPool {
 constructor(scene){
  this.scene=scene;this.active=[];this.free=Array.from({length:IMPACT_CAPACITY},()=>({x:0,y:0,z:0,age:0,duration:0,style:0,cast:0,seed:0,scale:1,r:1,g:1,b:1,serial:0,distance:0}));this.serial=0;
  this.info=new THREE.InstancedBufferAttribute(new Float32Array(IMPACT_CAPACITY*4),4).setUsage(THREE.DynamicDrawUsage);
  this.hues=new THREE.InstancedBufferAttribute(new Float32Array(IMPACT_CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage);
  this.position=new THREE.Vector3();this.scale=new THREE.Vector3();this.matrix=new THREE.Matrix4();this.rotation=new THREE.Quaternion();this.eye=new THREE.Vector3();
  this.batches=[0,1].map(surface=>{
   const geo=new THREE.PlaneGeometry(1,1);geo.setAttribute('effectInfo',this.info);geo.setAttribute('effectHue',this.hues);
   const material=new THREE.ShaderMaterial({uniforms:{surface:{value:surface}},vertexShader,fragmentShader,transparent:true,side:THREE.DoubleSide,depthWrite:false,blending:THREE.NormalBlending});
   const batch=new THREE.InstancedMesh(geo,material,IMPACT_CAPACITY);batch.name=surface?'impact-floor-pool':'impact-energy-pool';batch.userData.noAO=true;batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);batch.frustumCulled=false;batch.count=0;batch.visible=false;scene.add(batch);return batch;
  });
 }
 spawn(pos,color,style=0,cast=false,periodic=false){
  let e=this.free.pop();
  if(!e){e=this.active[0];for(const candidate of this.active)if(candidate.serial<e.serial)e=candidate;}
  else this.active.push(e);
  e.x=pos[0];e.y=pos[1]??1;e.z=pos[2];e.age=0;e.style=style;e.cast=cast?1:0;e.seed=(++this.serial*2.399963)%6.283185;e.serial=this.serial;
  e.duration=cast?.22:periodic?.32:style===3?.52:style===0||style>=6?.38:.62;
  e.scale=(cast?.28:periodic?.5:style===0||style>=6?.70:1.25);
  e.r=color.r;e.g=color.g;e.b=color.b;return e;
 }
 update(dt,camera){
  for(let i=this.active.length-1;i>=0;i--){const e=this.active[i];e.age+=dt;if(e.age>=e.duration){this.free.push(e);this.active[i]=this.active[this.active.length-1];this.active.pop();}}
  if(camera){this.rotation.copy(camera.quaternion);camera.getWorldPosition(this.eye);for(const e of this.active)e.distance=(e.x-this.eye.x)**2+(e.y-this.eye.y)**2+(e.z-this.eye.z)**2;this.active.sort(farFirst);}else this.rotation.identity();
  for(let i=0;i<this.active.length;i++){
   const e=this.active[i],age=e.age/e.duration,size=e.scale*(.65+age*.7);this.info.setXYZW(i,age,e.style,e.cast,e.seed);this.hues.setXYZ(i,e.r,e.g,e.b);
   this.position.set(e.x,e.y,e.z);this.scale.setScalar(size);this.matrix.compose(this.position,this.rotation,this.scale);this.batches[0].setMatrixAt(i,this.matrix);
   // Keep cast glyphs off the floor; their second batch is a zero-sized quad.
   this.position.set(e.x,.025,e.z);this.scale.setScalar(e.cast?0:size);this.matrix.compose(this.position,FLOOR_ROTATION,this.scale);this.batches[1].setMatrixAt(i,this.matrix);
  }
  this.info.needsUpdate=this.hues.needsUpdate=true;
  for(const batch of this.batches){batch.count=this.active.length;batch.visible=!!batch.count;batch.instanceMatrix.needsUpdate=true;}
 }
 clear(){this.free.push(...this.active);this.active.length=0;for(const batch of this.batches){batch.count=0;batch.visible=false;}}
 dispose(){this.clear();for(const batch of this.batches)removeObject(this.scene,batch);}
}
