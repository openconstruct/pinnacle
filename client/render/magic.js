// Snapshot-owned magic. Fixed trail samples and shared school resources;
// positions/damage remain owned by the simulation. No additional lights.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {SCHOOL_HUE} from './assets.js';
const AXIS=new THREE.Vector3(0,0,1),STYLE={ballista:0,viscus:1,miasma:2,plasma:3,pneuma:4,vita:5};
export const TRAIL_SAMPLES=14;
const materialCache=new Map(),geometryCache=new Map();
const shared=resource=>{resource.userData.sharedAsset=true;return resource;};
export function energyMaterial(school,outer=false){
 school=SCHOOL_HUE[school]?school:'ballista';
 const key=school+(outer?'-shell':'-core');if(materialCache.has(key))return materialCache.get(key);
 const m=shared(new THREE.ShaderMaterial({uniforms:{hue:{value:new THREE.Color(SCHOOL_HUE[school]??SCHOOL_HUE.ballista)},time:{value:0},outer:{value:outer?1:0},style:{value:STYLE[school]??0}},transparent:outer||school==='viscus'||school==='miasma',depthWrite:!outer&&school!=='viscus'&&school!=='miasma',blending:outer?THREE.AdditiveBlending:THREE.NormalBlending,
 vertexShader:`uniform float time;uniform float style;varying vec3 p;varying vec3 n;varying vec3 eye;void main(){p=position;vec3 q=position;if(style>2.5&&style<3.5){float tail=clamp(-position.z/.25,0.,1.);q.x+=sin(position.z*28.-time*17.)*(.006+tail*.018);q.y+=cos(position.z*23.-time*13.)*(.006+tail*.014);}vec4 v=modelViewMatrix*vec4(q,1.);n=normalize(normalMatrix*normal);eye=-v.xyz;gl_Position=projectionMatrix*v;}`,
 fragmentShader:`uniform vec3 hue;uniform float time;uniform float outer;uniform float style;varying vec3 p;varying vec3 n;varying vec3 eye;
void main(){float bands=sin(p.z*65.-time*14.+p.y*19.),vein=sin(p.x*43.+sin(p.y*31.+time*5.)*2.+p.z*27.-time*11.);float edge=pow(1.-abs(dot(normalize(n),normalize(eye))),2.);float glow=.65+pow(abs(vein),7.)*.75;
if(style<.5)glow=.45+abs(n.y)*.3+pow(max(0.,vein),18.)*.35;
else if(style<1.5)glow=.72+edge*.3+pow(max(0.,bands),16.)*4.0;
else if(style<2.5)glow=.9+pow(max(0.,bands),9.)*2.8;
else if(style<3.5)glow=1.0+pow(max(0.,vein),6.)*4.5+edge*.35;
else if(style<4.5)glow=.8+pow(max(0.,bands),14.)*3.8;
else glow=.55+pow(max(0.,sin(p.z*100.+p.x*40.)),18.)*2.;
float alpha=outer>.5?.06+edge*.16+pow(abs(bands),12.)*.12:(style>.5&&style<2.5?.65+edge*.25:1.);gl_FragColor=vec4(hue*glow,alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`}));materialCache.set(key,m);return m;
}
function join(parts){const list=parts.map(p=>{if(!p.index)return p;const g=p.toNonIndexed();p.dispose();return g;});const g=mergeGeometries(list,false);for(const p of list)p.dispose();return g;}
function arc(radius,width,phase=0,tilt=0){const g=new THREE.TorusGeometry(radius,width,5,28,Math.PI*1.45);g.rotateZ(phase);g.rotateY(tilt);return g;}
function schoolGeometry(school,outer=false){
 const key=school+(outer?'-shell':'-core');if(geometryCache.has(key))return geometryCache.get(key);let geo;
 if(school==='ballista'){
  geo=new THREE.IcosahedronGeometry(.13,1);geo.scale(.8,.85,1.65);const p=geo.attributes.position;for(let i=0;i<p.count;i++){const k=1+.12*Math.sin(p.getX(i)*153+p.getY(i)*119+p.getZ(i)*67);p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k);}geo.computeVertexNormals();
 }else if(school==='viscus'){
  geo=outer?join([arc(.105,.006,0,.4),arc(.105,.006,Math.PI,-.4)]):new THREE.LatheGeometry([[0,-.29],[.035,-.23],[.080,-.04],[.065,.10],[.025,.24],[0,.31]].map(p=>new THREE.Vector2(...p)),20).rotateX(Math.PI/2);
 }else if(school==='miasma'){
  geo=join([arc(.17,.014,0,.32),arc(.125,.012,Math.PI,-.55)]);
 }else if(school==='pneuma'){
  geo=join([new THREE.OctahedronGeometry(.11,0).scale(.65,.65,1.8),arc(.17,.008,.2,.5),arc(.13,.008,Math.PI,-.6)]);
 }else if(school==='vita'){
  const thorn=new THREE.ConeGeometry(.067,.46,7).rotateX(Math.PI/2);geo=join([thorn,new THREE.ConeGeometry(.055,.20,4).rotateX(Math.PI/2).rotateZ(.6).translate(.035,0,-.13),new THREE.ConeGeometry(.055,.20,4).rotateX(Math.PI/2).rotateZ(-.6).translate(-.035,0,-.13)]);
 }else{
  geo=new THREE.SphereGeometry(outer?.16:.105,18,12);geo.scale(.9,1,outer?1.8:2.1);const p=geo.attributes.position;for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+Math.sin(p.getZ(i)*15)*.016);geo.computeVertexNormals();
 }
 shared(geo);geometryCache.set(key,geo);return geo;
}
function arrowResources(){
 if(!geometryCache.has('arrow-shaft')){geometryCache.set('arrow-shaft',shared(new THREE.CylinderGeometry(.012,.012,.55,6).rotateX(Math.PI/2)));geometryCache.set('arrow-tip',shared(new THREE.ConeGeometry(.03,.1,4).rotateX(Math.PI/2)));materialCache.set('arrow-shaft',shared(new THREE.MeshStandardMaterial({color:0x80694b,roughness:.8})));materialCache.set('arrow-tip',shared(new THREE.MeshStandardMaterial({color:0xbfc3c5,metalness:.7,roughness:.4})));}
}
function trailMaterial(school){
 const key=school+'-trail';if(materialCache.has(key))return materialCache.get(key);
 const m=shared(new THREE.ShaderMaterial({uniforms:{hue:{value:new THREE.Color(SCHOOL_HUE[school])}},transparent:true,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false,
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform vec3 hue;varying vec2 vUv;void main(){float edge=pow(max(0.,1.-abs(vUv.y*2.-1.)),1.8);float a=edge*pow(vUv.x,1.4)*.44;gl_FragColor=vec4(hue*(1.+edge*.25),a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`}));materialCache.set(key,m);return m;
}
// A small school-shaped palm focus shares the projectile's static finish.
export function buildSpellFocus(school){
 school=SCHOOL_HUE[school]?school:'ballista';const g=new THREE.Group();g.userData.spellSchool=school;g.add(new THREE.Mesh(schoolGeometry(school),energyMaterial(school)));g.scale.setScalar(.22);g.position.y=.12;return g;
}
export function buildProjectile(p){
 const g=new THREE.Group(),school=SCHOOL_HUE[p.school]?p.school:p.school?'ballista':null,data=g.userData;
 data.noAO=true;data.school=school;data.snapshotSchool=p.school??null;data.history=[];data.age=0;data.samples=Array.from({length:school?TRAIL_SAMPLES:1},()=>({pos:new THREE.Vector3(),time:0}));data.freeSamples=[...data.samples];data.point=new THREE.Vector3();data.delta=new THREE.Vector3();data.facing=new THREE.Quaternion();
 const head=new THREE.Group();g.add(head);data.head=head;data.materials=[];
 if(!school){arrowResources();head.add(new THREE.Mesh(geometryCache.get('arrow-shaft'),materialCache.get('arrow-shaft')));const tip=new THREE.Mesh(geometryCache.get('arrow-tip'),materialCache.get('arrow-tip'));tip.position.z=.3;head.add(tip);return g;}
 const mat=energyMaterial(school);head.add(new THREE.Mesh(schoolGeometry(school),mat));data.materials.push(mat);
 if(school==='plasma'||school==='viscus'){const shell=energyMaterial(school,true);head.add(new THREE.Mesh(schoolGeometry(school,true),shell));data.materials.push(shell);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array((TRAIL_SAMPLES-1)*3*6*3),3).setUsage(THREE.DynamicDrawUsage));geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array((TRAIL_SAMPLES-1)*3*6*2),2).setUsage(THREE.DynamicDrawUsage));geo.setDrawRange(0,0);
 const trail=new THREE.Mesh(geo,trailMaterial(school));trail.frustumCulled=false;g.add(trail);data.trail=trail;data.strands=school==='ballista'||school==='vita'?1:school==='miasma'?2:3;
 return g;
}
export function updateProjectile(g,p,dt,t,eye=null){
 const d=g.userData,point=d.point.set(...p.pos),prev=d.history[0],delta=d.delta;d.age+=dt;g.position.copy(point);
 if(prev)delta.subVectors(point,prev.pos);else delta.set(0,0,0);
 const distance=delta.lengthSq();if(distance>.00001)d.facing.setFromUnitVectors(AXIS,delta.normalize());d.head.quaternion.copy(d.facing);if(d.school==='miasma'||d.school==='pneuma')d.head.rotateZ(t*(d.school==='miasma'?7:2.2));
 const ex=eye?.x??eye?.[0],ey=eye?.y??eye?.[1],ez=eye?.z??eye?.[2],near=Number.isFinite(ex+ey+ez);
 const nearScale=near ? .25+.75*THREE.MathUtils.smoothstep(Math.hypot(point.x-ex,point.y-ey,point.z-ez),.35,1.25):1;d.head.scale.setScalar(nearScale);
 for(const m of d.materials)m.uniforms.time.value=t;
 if(distance>16){d.freeSamples.push(...d.history);d.history.length=0;}
 // Old samples retire in chronological order. Sample objects/vectors are reused.
 while(d.history.length&&t-d.history.at(-1).time>=.18)d.freeSamples.push(d.history.pop());
 if(!prev||distance>.0001){const sample=d.history.length>=d.samples.length?d.history.pop():d.freeSamples.pop();sample.pos.copy(point);sample.time=t;d.history.unshift(sample);}
 if(!d.trail)return;
 const a=d.trail.geometry.attributes.position,u=d.trail.geometry.attributes.uv;let v=0,fadeA=1,fadeB=1;
 const emit=(x,y,z,s,end)=>{a.setXYZ(v,x,y,z);u.setXY(v,end?fadeB:fadeA,s);v++;};
 for(let i=0;i<d.history.length-1;i++){
  const A=d.history[i].pos,B=d.history[i+1].pos,ax=A.x-point.x,ay=A.y-point.y,az=A.z-point.z,bx=B.x-point.x,by=B.y-point.y,bz=B.z-point.z;
  fadeA=Math.max(0,1-(t-d.history[i].time)/.18)*(near?THREE.MathUtils.smoothstep(Math.hypot(A.x-ex,A.y-ey,A.z-ez),.2,.85):1);fadeB=Math.max(0,1-(t-d.history[i+1].time)/.18)*(near?THREE.MathUtils.smoothstep(Math.hypot(B.x-ex,B.y-ey,B.z-ez),.2,.85):1);
  const dx=bx-ax,dy=by-ay,dz=bz-az,len=Math.hypot(dx,dy,dz)||1;let rx=-dz,ry=0,rz=dx;
  if(eye){const vx=(eye.x??eye[0])-(A.x+B.x)*.5,vy=(eye.y??eye[1])-(A.y+B.y)*.5,vz=(eye.z??eye[2])-(A.z+B.z)*.5;rx=dy*vz-dz*vy;ry=dz*vx-dx*vz;rz=dx*vy-dy*vx;}
  let rl=Math.hypot(rx,ry,rz);if(rl<.000001){rx=-dz;ry=0;rz=dx;rl=Math.hypot(rx,rz);}
  if(rl<.000001){rx=1;ry=0;rz=0;}else{rx/=rl;ry/=rl;rz/=rl;}
  const ux=(dy*rz-dz*ry)/len,uy=(dz*rx-dx*rz)/len,uz=(dx*ry-dy*rx)/len;
  for(let strand=0;strand<d.strands;strand++){
   const angle=t*8-i*.65+strand*Math.PI*2/d.strands,c=Math.cos(angle),s=Math.sin(angle),spread=(d.school==='ballista'||d.school==='vita'?.025:.05)*nearScale,ox=(rx*c+ux*s)*spread,oy=(ry*c+uy*s)*spread,oz=(rz*c+uz*s)*spread;
   const ra=.035*(1-i/TRAIL_SAMPLES)*nearScale,rb=.035*(1-(i+1)/TRAIL_SAMPLES)*nearScale,x=ax+ox,y=ay+oy,z=az+oz,X=bx+ox,Y=by+oy,Z=bz+oz;
   emit(x-rx*ra,y-ry*ra,z-rz*ra,0,0,i);emit(x+rx*ra,y+ry*ra,z+rz*ra,1,0,i);emit(X-rx*rb,Y-ry*rb,Z-rz*rb,0,1,i);emit(x+rx*ra,y+ry*ra,z+rz*ra,1,0,i);emit(X+rx*rb,Y+ry*rb,Z+rz*rb,1,1,i);emit(X-rx*rb,Y-ry*rb,Z-rz*rb,0,1,i);
  }
 }
 a.needsUpdate=u.needsUpdate=true;d.trail.geometry.setDrawRange(0,v);
}
