import fs from 'node:fs/promises';
import {register} from 'node:module';
register('./three-loader.mjs',import.meta.url);
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
export async function loadRig(name, directory=new URL('../art/mesh/',import.meta.url)){
 const b=await fs.readFile(new URL(name+'.glb',directory)),length=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+length));
 // Geometry/animation test: omit embedded image decoding in the Node loader.
 for(const m of j.materials)delete m.pbrMetallicRoughness?.baseColorTexture;
 const text=Buffer.from(JSON.stringify(j)),padded=Buffer.alloc(Math.ceil(text.length/4)*4,32);text.copy(padded);
 const header=Buffer.alloc(20);b.copy(header,0,0,20);header.writeUInt32LE(20+padded.length+b.length-20-length,8);header.writeUInt32LE(padded.length,12);
 const bytes=Buffer.concat([header,padded,b.subarray(20+length)]);return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
}
