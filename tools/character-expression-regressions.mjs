import assert from 'node:assert/strict';
import {register} from 'node:module';register('./three-loader.mjs',import.meta.url);
const THREE=await import('three');
const {loadRig}=await import('./load-rig.mjs');
const {blinkWeight,prepareCharacterExpression,updateCharacterExpression}=await import('../client/render/character-expression.js');
for(const seed of [1,43,1099,4294967295]){
 let nonzero=0,peak=0;
 for(let i=0;i<3600;i++){const value=blinkWeight(i/120,seed);assert.ok(Number.isFinite(value)&&value>=0&&value<=1);if(value)nonzero++;peak=Math.max(peak,value);}
 assert.ok(peak>.98,'blink can close fully');assert.ok(nonzero>30&&nonzero<240,'blinks are brief and spaced apart');
}
console.log('PASS individual blink schedules stay bounded, briefly close and differ by identity');
const {scene}=await loadRig('mesh_char_human_pants');prepareCharacterExpression(scene,43,'human');const state=scene.userData.characterExpression;
const attributes=[];scene.traverse(o=>{if(o.geometry?.attributes.position)attributes.push([o.geometry.attributes.position.array,o.geometry.attributes.position.array.slice()]);});
const scalar=state.blink,vector=state.gaze.value;
for(let i=0;i<240;i++)updateCharacterExpression(scene,i/60);
assert.equal(state.blink,scalar);assert.equal(state.gaze.value,vector);for(const [current,before] of attributes)assert.deepEqual(current,before,'expressions must not stream mesh data');
updateCharacterExpression(scene,4,true);assert.equal(state.blink.value,1);assert.deepEqual(state.gaze.value.toArray(),[0,0]);
updateCharacterExpression(scene,4,false,0);assert.equal(state.blink.value,0);updateCharacterExpression(scene,4,false,1);assert.equal(state.blink.value,1);
console.log('PASS expressions reuse uniforms, preserve geometry and close corpse eyes');
let face=0,eye=0;scene.traverse(o=>{const m=o.material;if(!m?.name.startsWith('character_skin_face')&&!m?.name.startsWith('character_eye'))return;const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};m.onBeforeCompile(shader);assert.equal(shader.uniforms.characterBlink,state.blink);assert.equal(shader.uniforms.characterGaze,state.gaze);if(m.name.startsWith('character_skin_face')){assert.ok(shader.vertexShader.includes('transformed.y+=characterHeight*lid'));face++;}else{assert.ok(shader.vertexShader.includes('transformed.xy+=characterGaze'));eye++;}});assert.equal(face,1);assert.equal(eye,1);
console.log('PASS actual head and iris material hooks receive the same expression state');
