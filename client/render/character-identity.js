import {prepareCharacterExpression} from './character-expression.js';
import * as THREE from 'three';
import {getTexture} from './assets.js';
import {addSurfaceRelief} from './surface-relief.js';

// Small anatomical changes are applied once to owned head geometry, before skinning.
// Eye sockets/eyeballs, the neck seam and the character's height stay in place.
const faces=[
 {jaw:-.17,cheek:-.14,nose:.55,brow:.35,tone:[.82,.70,.61],hairline:.978,hair:.32,crop:.0025,hairTone:[.25,.18,.12]},
 {jaw:.22,cheek:.12,nose:-.30,brow:.50,tone:[.63,.44,.31],hairline:.970,hair:.58,crop:.004,hairTone:[.14,.10,.07]},
 {jaw:-.08,cheek:.18,nose:-.45,brow:-.20,tone:[1,.94,.88],hairline:1.1,hair:0,crop:0,hairTone:[.3,.25,.19]},
 {jaw:.12,cheek:-.18,nose:1,brow:.15,tone:[.88,.76,.62],hairline:.990,hair:.20,crop:.0015,hairTone:[.48,.43,.36]},
 {jaw:-.20,cheek:.02,nose:.10,brow:-.30,tone:[.53,.35,.24],hairline:.965,hair:0,crop:.005,hairTone:[.10,.075,.055]},
 {jaw:.05,cheek:.08,nose:.45,brow:.65,tone:[.94,.84,.75],hairline:1.1,hair:.70,crop:0,hairTone:[.25,.19,.13]},
];
export function identityHash(identity){let h=2166136261;for(const c of String(identity)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}h=Math.imul(h^(h>>>16),0x85ebca6b);h=Math.imul(h^(h>>>13),0xc2b2ae35);return (h^(h>>>16))>>>0;}
export function headProfile(identity){return faces[identityHash(identity)%faces.length];}
const bell=(v,center,width)=>Math.exp(-Math.pow((v-center)/width,2));
export function shapeHeadPoint(x,y,z,height,profile){
 const yy=y/height,xx=x/height,zz=z/height;
 const eyeGuard=1-(1-THREE.MathUtils.smoothstep(Math.abs(yy-.9275),.008,.012))*THREE.MathUtils.smoothstep(Math.abs(xx),.006,.012)*(1-THREE.MathUtils.smoothstep(Math.abs(xx),.032,.043));
 const front=THREE.MathUtils.smoothstep(zz,.025,.065)*eyeGuard*THREE.MathUtils.smoothstep(yy,.846,.861);
 const jaw=bell(yy,.875,.026)*front;
 const cheek=bell(yy,.905,.020)*front*(1-bell(xx,0,.016));
 const nose=bell(yy,.909,.012)*bell(xx,0,.014)*THREE.MathUtils.smoothstep(zz,.078,.095)*eyeGuard;
 const brow=bell(yy,.943,.006)*front;
 // Cropped hair has a small physical crown, faded into the scalp at load time.
 // It uses the existing head surface, so skinning and material count stay fixed.
 const crown=THREE.MathUtils.smoothstep(yy,profile.hairline-.003,profile.hairline+.014)*profile.crop;
 return [x*(1+crown*3+jaw*profile.jaw*.65+cheek*profile.cheek*.45),y+crown-jaw*profile.jaw*height*.012,z+height*(nose*profile.nose*.009+brow*profile.brow*.003)];
}
export function applyCharacterIdentity(root,identity,race='human'){
 if(root.userData.characterIdentity!==undefined)return;
 root.userData.characterIdentity=identity;
 const profile=headProfile(identity),height=({human:1.68,elf:1.78,dwarf:1.29})[race]??1.68;
 const tone=new THREE.Color().setRGB(...profile.tone),leatherTone=new THREE.Color().setRGB(.84+profile.cheek*.4,.82+profile.jaw*.4,.78+profile.brow*.2);
 root.traverse(o=>{
  const materials=Array.isArray(o.material)?o.material:[o.material];
  for(const m of materials){
   if(!m?.isMeshStandardMaterial)continue;
   if(m.name.startsWith('character_skin'))m.color.multiply(tone);
   if(m.name.startsWith('character_leather'))m.color.multiply(leatherTone);
   if(m.name.startsWith('creature_fur_character_beard')){
    const g=o.geometry.clone();g.userData={...g.userData,sharedAsset:false};o.geometry=g;
    const a=g.attributes.position,top=height*.898;
    for(let i=0;i<a.count;i++){const y=a.getY(i);a.setY(i,top+(y-top)*(1+profile.jaw));a.setX(i,a.getX(i)*(1+profile.cheek*.45));}
    a.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    m.color.setRGB(.76+profile.brow*.2,.68+profile.jaw*.2,.56+profile.cheek*.2);
   }
   if(!m.name.startsWith('character_skin_face'))continue;
   const geometry=o.geometry.clone();geometry.userData={...geometry.userData,sharedAsset:false};o.geometry=geometry;
   const p=geometry.attributes.position;
   for(let i=0;i<p.count;i++)p.setXYZ(i,...shapeHeadPoint(p.getX(i),p.getY(i),p.getZ(i),height,profile));
   p.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
   const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
   m.onBeforeCompile=shader=>{
    m.faceHairMap??=getTexture('tex_fur_detail');
    previous(shader);
    shader.uniforms.faceHairTone={value:new THREE.Vector3(...profile.hairTone)};shader.uniforms.characterHair={value:m.faceHairMap};shader.uniforms.faceHeight={value:height};shader.uniforms.faceStubble={value:profile.hair};shader.uniforms.faceHairline={value:profile.hairline};
    shader.vertexShader='varying vec3 identityPosition;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nidentityPosition=position;');
    shader.fragmentShader='varying vec3 identityPosition;uniform float faceHeight;uniform float faceStubble;uniform float faceHairline;uniform sampler2D characterHair;uniform vec3 faceHairTone;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 faceP=identityPosition/faceHeight;
float beard=(1.-smoothstep(.883,.904,faceP.y))*smoothstep(.848,.868,faceP.y);
float moustache=smoothstep(.894,.899,faceP.y)*(1.-smoothstep(.904,.909,faceP.y))*(1.-smoothstep(.019,.034,abs(faceP.x)));
float hairMask=max(beard,moustache)*smoothstep(.060,.082,faceP.z);
float hairAA=1.-smoothstep(.3,1.,max(fwidth(identityPosition.x)*1720.,fwidth(identityPosition.y)*1930.));
float hairGrain=.96+.04*sin(identityPosition.x*1720.)*sin(identityPosition.y*1930.)*hairAA;
diffuseColor.rgb*=1.-hairMask*faceStubble*hairGrain;
float browX=(abs(faceP.x)-.0205)/.013;
float browY=.9435+.0020*(1.-browX*browX);
float eyebrows=(1.-smoothstep(.0004,.0013,abs(faceP.y-browY)))*(1.-smoothstep(.8,1.15,abs(browX)))*smoothstep(.052,.073,faceP.z);
diffuseColor.rgb*=1.-eyebrows*.38;
// Wrap the crop down the back and temples, rather than painting a level cap.
float frontHair=smoothstep(-.015,.065,faceP.z);
float recession=exp(-pow((abs(faceP.x)-.035)/.014,2.))*.006*frontHair;
float hairline=mix(.916,faceHairline,frontHair)+recession;
float strandEdge=.00065*sin(faceP.x*1100.+faceP.z*700.);
float scalp=smoothstep(hairline-.0015+strandEdge,hairline+.002+strandEdge,faceP.y)*(1.-step(1.,faceHairline));
// Leave the pinna bare where it projects beyond the side of the cranium.
scalp*=1.-smoothstep(.058,.066,abs(faceP.x))*(1.-smoothstep(.945,.957,faceP.y));
vec3 hairSample=texture2D(characterHair,identityPosition.xy*3.).rgb;
float hairLuma=dot(hairSample,vec3(.2126,.7152,.0722));
float hairCoat=clamp(sqrt(max(hairLuma,0.)/.12),.7,1.4);
diffuseColor.rgb*=mix(vec3(1.),faceHairTone*hairCoat,scalp);
`);
    addSurfaceRelief(shader,'(scalp+hairMask*faceStubble)*sqrt(max(hairLuma,0.))*.001');
   };m.customProgramCacheKey=()=>cache+'-individual-face-v3';
  }
 });
 prepareCharacterExpression(root,identityHash(identity),race);
}
