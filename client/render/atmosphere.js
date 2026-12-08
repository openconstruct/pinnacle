import * as THREE from "three";

// Animated emissive fire uses two crossed planes. It stays attached to the
// authored brazier position and adds no collision or gameplay entities.
export function createFire(x, z) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, seed: { value: x * 1.73 + z * .91 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform float time; uniform float seed; varying vec2 vUv;
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){
        float y=vUv.y,x=vUv.x-.5;
        vec2 flow=vec2(x*7.+seed,y*5.-time*2.5);
        float turbulence=noise(flow)*.68+noise(flow*2.13+7.)*.32;
        float sway=sin(y*7.-time*3.+seed)*.055*y;
        float width=mix(.43,.015,pow(y,.70));
        float body=1.-abs(x-sway)/max(.01,width);
        float leftH=.62+.11*sin(time*2.7+seed),rightH=.73+.13*sin(time*3.1+seed+2.);
        float left=1.-abs(x+.19-sway*.65)/max(.012,.18*(1.-y/leftH));
        float right=1.-abs(x-.18-sway*.8)/max(.012,.17*(1.-y/rightH));
        body=max(body,max(left-10.*smoothstep(leftH-.08,leftH,y),right-10.*smoothstep(rightH-.08,rightH,y)));
        float flame=body-y*.50+(turbulence-.48)*1.10;
        float alpha=smoothstep(.05,.42,flame)*smoothstep(0.,.07,y)*(1.-smoothstep(.82,1.,y));
        float hot=clamp(body*(1.-y)*1.45,0.,1.);
        vec3 color=mix(vec3(1.25,.055,.005),vec3(2.0,.72,.075),hot);
        color=mix(color,vec3(2.4,1.65,.65),pow(hot,5.));
        if(alpha<.015)discard;
        gl_FragColor=vec4(color,alpha*.58);
      }`,
  });
  const geometry = new THREE.PlaneGeometry(.65,.78);
  const fire = new THREE.Group();
  for (const angle of [0,Math.PI/2]) {
    const plane=new THREE.Mesh(geometry,material);plane.rotation.y=angle;fire.add(plane);
  }
  fire.position.set(x,1.50,z);
  return {group:fire,material};
}

// One bounded draw call for slow-moving dust; each mote stays in its room.
export function createDust(rooms) {
  const data=[], seeds=[];
  for (const room of rooms.slice(0,40)) for (let i=0;i<4;i++) {
    const seed=room.x*12.31+room.z*4.17+i*7.73;
    const fraction=n=>Math.abs(Math.sin(n)*43758.5453)%1;
    data.push(room.x+.3+fraction(seed)*(room.w-.6),.4+fraction(seed+2)*2.1,room.z+.3+fraction(seed+1)*(room.h-.6));
    seeds.push(seed);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  const material=new THREE.PointsMaterial({color:0xb3b4a0,size:.025,transparent:true,opacity:.2,depthWrite:false});
  const points=new THREE.Points(geometry,material);
  return {points,original:data,seeds};
}
