import * as THREE from 'three';

export function blinkWeight(time,seed) {
 const period=3.5+(seed%17)*.17,duration=.18;
 const phase=((time+(seed%101)*.073)%period+period)%period;
 return phase<duration?Math.sin(Math.PI*phase/duration)**.75:0;
}
export function prepareCharacterExpression(root,seed,race='human') {
 const h=({human:1.68,elf:1.78,dwarf:1.29})[race]??1.68;
 const state={seed,height:{value:h},width:{value:race==='dwarf'?1.18:race==='elf'?.95:1},blink:{value:0},gaze:{value:new THREE.Vector2()}};
 root.userData.characterExpression=state;
 root.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material])){
  const face=m?.name.startsWith('character_skin_face'),eye=m?.name.startsWith('character_eye');
  if(!face&&!eye)continue;
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=shader=>{
   previous(shader);shader.uniforms.characterBlink=state.blink;shader.uniforms.characterGaze=state.gaze;shader.uniforms.characterHeight=state.height;shader.uniforms.characterEyeWidth=state.width;
   shader.vertexShader='uniform float characterBlink;uniform vec2 characterGaze;uniform float characterHeight;uniform float characterEyeWidth;\n'+shader.vertexShader;
   const deform=face?`vec3 ep=position/characterHeight;
float eyeX=(abs(ep.x)-.018474*characterEyeWidth)/.016;
float eyeSide=1.-smoothstep(.70,1.15,abs(eyeX));
float eyeFront=smoothstep(.049,.069,ep.z);
float upper=smoothstep(.927,.931,ep.y)*(1.-smoothstep(.935,.944,ep.y));
float lower=smoothstep(.904,.918,ep.y)*(1.-smoothstep(.922,.927,ep.y));
float lid=eyeSide*eyeFront*characterBlink;
transformed.y+=characterHeight*lid*(-upper*.0115+lower*.0038);
transformed.z+=characterHeight*lid*(upper*.0045+lower*.002);
`:'transformed.xy+=characterGaze;';
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+deform);
  };m.customProgramCacheKey=()=>key+'-expression-v1';
 }});
}
export function updateCharacterExpression(root,time,dead=false,override) {
 const s=root?.userData.characterExpression;if(!s)return;
 s.blink.value=override??(dead?1:blinkWeight(time,s.seed));
 const glance=Math.floor((time+s.seed*.013)/2.7);
 s.gaze.value.set(dead?0:Math.sin(glance*4.73+s.seed)*.0009,dead?0:Math.cos(glance*3.11+s.seed)*.00045);
}
