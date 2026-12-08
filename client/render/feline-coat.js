import * as THREE from 'three';

// Original bind-space pigment. Geometry carries scale metadata so stripes and
// rosettes stay attached when the skeleton moves. Uses the existing fur finish.
export function addFelinePigment(shader,material){
 const dims=material.userData.felineDims,scale=material.userData.felineScale;
 if(!Array.isArray(dims)||dims.length!==5||!Array.isArray(scale)||scale.length!==3)return;
 const kind=material.name.slice('creature_fur_'.length).split('.')[0];
 if(!['cat','jaguar','tiger'].includes(kind))return;
 shader.uniforms.felineDims={value:new THREE.Vector4(...dims.slice(0,4))};
 shader.uniforms.felineHeadZ={value:dims[4]};shader.uniforms.felineScale={value:new THREE.Vector3(...scale)};
 shader.vertexShader='varying vec3 felinePosition;varying vec3 felineNormal;\n'+shader.vertexShader;
 shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfelinePosition=position;felineNormal=normal;');
 shader.fragmentShader=`varying vec3 felinePosition;varying vec3 felineNormal;uniform vec4 felineDims;uniform float felineHeadZ;uniform vec3 felineScale;
 float felineBell(float x){return exp(-x*x*x*x);}
 float felineHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 `+shader.fragmentShader;
 const rosette=`float felineHash(vec2 p);
 vec2 felineRosette(vec2 q){
 q+=vec2(sin(q.y*1.7),sin(q.x*1.2))*.22;
 vec2 cell=floor(q),center=cell+.5;
 float seed=felineHash(cell);center+=vec2(seed-.5,felineHash(cell+17.3)-.5)*.23;
 vec2 delta=(q-center)*vec2(.9+seed*.25,1.05-seed*.12);
 float d=length(delta),aa=max(fwidth(d),.003);
 float ring=1.-smoothstep(.036+aa,.073+aa,abs(d-(.285+seed*.025)));
 float broken=.30+.70*smoothstep(-.55,.15,sin(atan(delta.y,delta.x)*3.+seed*9.));
 float dotMark=1.-smoothstep(.15-aa,.21+aa,d);
 return vec2(ring*broken,dotMark);}
 `;
 if(kind==='jaguar')shader.fragmentShader=rosette+shader.fragmentShader;
 const jaguar=`
 vec3 fn=normalize(vec3(-felineNormal.x*felineScale.x,felineNormal.z*felineScale.y,felineNormal.y*felineScale.z));
 vec3 felineWeights=pow(abs(fn),vec3(6.));felineWeights/=max(.001,felineWeights.x+felineWeights.y+felineWeights.z);
 vec2 marks=felineRosette(p.yz/r*vec2(3.25,3.1))*felineWeights.x+felineRosette(p.xz/r*vec2(3.25,3.1))*felineWeights.y+felineRosette(p.xy/r*vec2(3.25,3.1))*felineWeights.z;
 float faceMask=1.-smoothstep(headY-r*.18,headY+r*.25,p.y);
 float limbMask=1.-smoothstep(height*.35,height*.48,p.z);
 mark=mix(marks.x,marks.y,max(faceMask,limbMask));`;
 const tiger=`
 float phase=p.y/lengthBody*53.+sin(p.z/r*3.7)+sin(abs(p.x)/r*4.2)*.55;
 float wave=sin(phase),aa=max(fwidth(phase),.03);
 float stripe=smoothstep(.47-aa,.73+aa,wave);
 float taper=.45+.55*smoothstep(-.35,.55,sin(p.z/r*1.9+p.y/lengthBody*7.+.4));
 float face=felineBell((p.y-headY)/r/.90);
 float facePhase=abs(p.x)/r*13.+(p.z-felineHeadZ)/r*3.4+sin(p.y/r*4.)*.6;
 float faceStripe=smoothstep(.48-fwidth(facePhase),.77+fwidth(facePhase),sin(facePhase));
 mark=mix(stripe*taper,faceStripe*.82,face);`;
 const cat=`
 float phase=p.y/lengthBody*62.+sin(p.z/r*3.)*1.2+abs(p.x)/r*2.;
 mark=smoothstep(.61-fwidth(phase),.82+fwidth(phase),sin(phase))*.48;
 mark*=mix(1.,.50,felineBell((p.y-headY)/r/.9));`;
 shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 // The exporter bakes armature rest scale/rotation into these mesh positions.
 vec3 p=vec3(-felinePosition.x/felineScale.x,felinePosition.z/felineScale.y,felinePosition.y/felineScale.z);
 float height=felineDims.x,lengthBody=felineDims.y,r=felineDims.z,headY=felineDims.w;
 float underside=1.-smoothstep(height*.49,height*.66,p.z);
 float muzzle=felineBell((p.y-headY+r*.73)/(r*.36))*felineBell((p.z-felineHeadZ+r*.42)/(r*.25));
 float chin=felineBell((p.y-headY+r*.46)/(r*.58))*felineBell((p.z-felineHeadZ+r*.65)/(r*.20));
 float cream=max(underside*.67,max(muzzle*.93,chin*.90));
 float mark=0.;${kind==='jaguar'?jaguar:kind==='tiger'?tiger:cat}
 vec3 base=vec3(${kind==='cat'?'.265,.24,.20':kind==='jaguar'?'.57,.36,.12':'.62,.265,.070'});
 vec3 pigment=mix(base,vec3(.018,.014,.009),mark*(1.-cream*.5));
 // map_fragment runs before color_fragment: retain its triplanar fur detail
 // when replacing the coarse baked vertex pigment at this later stage.
 diffuseColor.rgb=mix(pigment,vec3(.66,.61,.49),cream)*furCoat;
 `);
}
