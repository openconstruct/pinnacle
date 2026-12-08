import {addSurfaceRelief} from './surface-relief.js';

// Shallow overlapping scales follow the bind-pose surface; animation cannot
// slide the pattern. Filter the pattern before it becomes subpixel noise.
export function finishScales(material, density=85, relief=.0012) {
  material.roughness=.76;
  material.envMapIntensity=.24;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 scalePosition;varying vec3 scaleNormal;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nscalePosition=position;scaleNormal=normal;');
    shader.fragmentShader=`varying vec3 scalePosition;varying vec3 scaleNormal;
float scaleTile(vec2 p) {
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  p.x+=mod(floor(p.y),2.)*.5;
  vec2 cell=fract(p)-.5;
  float dome=1.-smoothstep(.19,.53,length(cell*vec2(1.,1.22)));
  return mix(.43,dome,1.-smoothstep(.3,.9,footprint));
}
`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 scaleWeights=pow(abs(normalize(scaleNormal)),vec3(6.));
scaleWeights/=max(.001,scaleWeights.x+scaleWeights.y+scaleWeights.z);
vec3 sp=scalePosition*${density.toFixed(1)};
float scaleHeight=scaleTile(sp.yz)*scaleWeights.x+scaleTile(sp.xz)*scaleWeights.y+scaleTile(sp.xy)*scaleWeights.z;
diffuseColor.rgb*=.78+.32*scaleHeight;`);
    addSurfaceRelief(shader,'scaleHeight*'+relief.toFixed(5));
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor=.86-scaleHeight*.16;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
      '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=.65;');
  };
  material.customProgramCacheKey=()=> 'anatomical-filtered-scales-v2-'+density+'-'+relief;
}
