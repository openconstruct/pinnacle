import {useSceneDepth} from './depth-occlusion.js';
// client/render/post.js — the 360-era pass (guide P6 + PART 6).
// ACES tone mapping (set on renderer), UnrealBloomPass with quarter-resolution bright pass
// (restrained HDR highlights), FXAA, per-theme exp2 fog.
// Falls back to plain rendering if addons fail to load (never break the frame).

import * as THREE from "three";
import {FrameBudget} from "./frame-budget.js";

const SCHOOL_FOG = {
  ballista: 0x14161a, viscus: 0x0a1418, miasma: 0x101814,
  plasma: 0x180f0a, pneuma: 0x14101c, vita: 0x101408,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.composer = null;
    this.ready = false;
    this.budget=new FrameBudget();
    this.renderSize=new THREE.Vector2();
    this.size = renderer.getSize(new THREE.Vector2());
    this.init();
  }

  async init() {
    try {
      const { EffectComposer } = await import("three/addons/postprocessing/EffectComposer.js");
      const { RenderPass } = await import("three/addons/postprocessing/RenderPass.js");
      const { UnrealBloomPass } = await import("three/addons/postprocessing/UnrealBloomPass.js");
      const { ShaderPass } = await import("three/addons/postprocessing/ShaderPass.js");
      const { OutputPass } = await import("three/addons/postprocessing/OutputPass.js");
      const { FXAAShader } = await import("three/addons/shaders/FXAAShader.js");
      const { SSAOPass } = await import("three/addons/postprocessing/SSAOPass.js");
      const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType });
      rt.depthTexture = new THREE.DepthTexture(1280,720,THREE.UnsignedIntType);
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      // Contact occlusion under furniture and between stones. Reuse beauty
      // depth and reconstruct normals at half resolution, avoiding a scene redraw.
      this.ao = new SSAOPass(this.scene, this.camera, 640, 360, 8);
      this.ao.kernelRadius = .38;
      this.ao.minDistance = .001;
      this.ao.maxDistance = .065;
      useSceneDepth(this.ao);
      this.composer.addPass(this.ao);
      // Keep emissive magic bright without washing out the hands or stone.
      this.bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.34, 0.5, 1.05);
      this.composer.addPass(this.bloom);
      // Fold display-space grading into OutputPass: the same color transform,
      // one fewer full-resolution render target copy per frame.
      this.grade={uniforms:{enabled:{value:1},resolution:{value:new THREE.Vector2(1280,720)}}};
      const output=new OutputPass();
      Object.assign(output.uniforms,this.grade.uniforms);
      output.material.fragmentShader=output.material.fragmentShader.replace('precision highp float;','precision highp float;\nuniform float enabled;uniform vec2 resolution;');
      output.material.fragmentShader=output.material.fragmentShader.replace(/}\s*$/,`vec3 source=gl_FragColor.rgb;vec3 c=source;float l=dot(c,vec3(.2126,.7152,.0722));vec3 tone=mix(vec3(.967,.993,1.028),vec3(1.023,1.007,.981),smoothstep(.12,.8,l));c*=tone;c=mix(vec3(l),c,1.045);c=pow(max(c,vec3(0.)),vec3(1.018));vec2 p=(vUv-.5)*2.;float vignette=1.-.105*pow(clamp(dot(p,p)*.5,0.,1.),1.4);float dither=(fract(sin(dot(floor(vUv*resolution),vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor.rgb=mix(source,c*vignette+dither,enabled);}`);
      this.composer.addPass(output);
      this.fxaa = new ShaderPass(FXAAShader);
      this.fxaa.material.uniforms.resolution.value.set(1 / 1280, 1 / 720);
      this.composer.addPass(this.fxaa);
      this.ready = true;
      this.setSize(this.size.x, this.size.y);
    } catch (err) {
      console.warn("[post] composer unavailable, plain rendering:", err?.message ?? err);
      this.ready = false;
    }
  }

  setSize(w, h) {
    this.size.set(w, h);
    const scale=this.budget.scale;w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
    this.renderSize.set(w,h);
    this.composer?.setSize(w, h);
    this.grade?.uniforms.resolution.value.set(w,h);
    this.ao?.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    // Bright-pass bloom starts at quarter display resolution. Core spell
    // geometry remains full-resolution; only the soft halo uses this buffer.
    this.bloom?.setSize(Math.ceil(w/2),Math.ceil(h/2));
    // FXAA follows composer pixel dimensions.
    if (this.fxaa) this.fxaa.material.uniforms.resolution.value.set(1 / w, 1 / h);
  }

  setTheme(theme) {
    // per-theme fog wash (guide P6): exp2 0.02, color tinted toward the school
    if (this.scene.fog && this.scene.fog.isFogExp2) {
      this.scene.fog.density = 0.02;
      this.scene.fog.color.setHex(SCHOOL_FOG[theme] ?? 0x0a0a0c);
    }
  }

  render(dt) {
    if(this.ready&&this.budget.sample(dt))this.setSize(this.size.x,this.size.y);
    if (this.ready && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

export default Post;
