// World-space weathering stays continuous across cells, rooms and stone piers.
// Opaque material work only: no decals, textures, geometry or additional passes.
export function finishWeatheredStone(material, floor=false) {
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 stoneWorld;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
vec4 stoneP=vec4(transformed,1.);
#ifdef USE_BATCHING
stoneP=batchingMatrix*stoneP;
#endif
#ifdef USE_INSTANCING
stoneP=instanceMatrix*stoneP;
#endif
stoneWorld=(modelMatrix*stoneP).xyz;`);
  shader.fragmentShader=`varying vec3 stoneWorld;
float stoneHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float stoneNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(stoneHash(i),stoneHash(i+vec2(1.,0.)),f.x),mix(stoneHash(i+vec2(0.,1.)),stoneHash(i+1.),f.x),f.y);}
`+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
vec2 stoneUV=${floor?'stoneWorld.xz':'vec2(stoneWorld.x+stoneWorld.z,stoneWorld.y)'};
float stonePatch=stoneNoise(stoneUV*.73)*.7+stoneNoise(stoneUV*2.9+7.)*.3;
float stoneDamp=${floor?'smoothstep(.52,.84,stonePatch)*.52':'(1.-smoothstep(.05,.95+stonePatch*.55,stoneWorld.y))*smoothstep(.20,.70,stonePatch)'};
float stoneStreak=stoneNoise(stoneUV*vec2(5.2,.48)+19.);
float stoneStain=${floor?'.0':'smoothstep(.58,.85,stoneStreak)*.20'};
float stonePatina=.70+stonePatch*.36;
diffuseColor.rgb*=vec3(.93,.96,1.)*stonePatina;
diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.56,.49),stoneDamp);
diffuseColor.rgb*=1.-stoneStain;
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor-stoneDamp*.28,.48,.98);`);
 };
 material.customProgramCacheKey=()=>floor?'weathered-paving-v1':'weathered-masonry-v1';
 return material;
}
