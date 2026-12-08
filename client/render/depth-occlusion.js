// SSAO needs geometric surface normals, not a second draw of every creature.
// Reconstruct them from the beauty pass depth, choosing the closer neighbor
// on each axis so foreground silhouettes do not borrow background normals.
export function useSceneDepth(ao) {
  const source=ao.ssaoMaterial.fragmentShader;
  const start=source.indexOf('vec3 getViewNormal(');
  const end=source.indexOf('\n\t\tvoid main()',start);
  if(start<0||end<0) throw new Error('Unsupported SSAO shader layout');
  ao.ssaoMaterial.fragmentShader=source.slice(0,start)+`
vec3 depthPosition(vec2 uv) {
  float d=getDepth(uv);
  return getViewPosition(uv,d,getViewZ(d));
}
vec3 getViewNormal(const in vec2 uv) {
  vec2 pixel=1./resolution;
  vec3 p=depthPosition(uv);
  vec3 l=depthPosition(uv-vec2(pixel.x,0.));
  vec3 r=depthPosition(uv+vec2(pixel.x,0.));
  vec3 b=depthPosition(uv-vec2(0.,pixel.y));
  vec3 t=depthPosition(uv+vec2(0.,pixel.y));
  vec3 dx=abs(p.z-l.z)<abs(r.z-p.z)?p-l:r-p;
  vec3 dy=abs(p.z-b.z)<abs(t.z-p.z)?p-b:t-p;
  vec3 n=cross(dx,dy);
  return dot(n,n)>1e-16?normalize(n):vec3(0.,0.,1.);
}
`+source.slice(end);
  ao.ssaoMaterial.needsUpdate=true;
  ao.overrideVisibility=()=>{};
  ao.restoreVisibility=()=>{};
  ao.renderOverride=()=>{};
  const render=ao.render.bind(ao);
  ao.render=(renderer,write,read,...args)=>{
    ao.ssaoMaterial.uniforms.tDepth.value=read.depthTexture;
    ao.depthRenderMaterial.uniforms.tDepth.value=read.depthTexture;
    render(renderer,write,read,...args);
  };
}
