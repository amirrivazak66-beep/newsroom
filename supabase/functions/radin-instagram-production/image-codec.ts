import decodeWebp,{init as initWebp} from 'npm:@jsquash/webp@1.5.0/decode.js';
import {encode} from 'npm:fast-png@6.4.0';
import {posterImageGeometry,posterBase64} from './core.mjs';
let ready:Promise<void>|null=null;
export async function renderablePosterImage(data:string){
 posterImageGeometry(data); // Bound decoded memory before initializing a codec.
 if(!data.startsWith('data:image/webp;'))return data;
 ready??=(async()=>{
  if(!(globalThis as any).ImageData)(globalThis as any).ImageData=class {data:any;width:number;height:number;constructor(data:any,width:number,height:number){this.data=data;this.width=width;this.height=height;}};
  const r=await fetch('https://unpkg.com/@jsquash/webp@1.5.0/codec/dec/webp_dec.wasm',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('poster_webp_codec_unavailable');
  await initWebp(await WebAssembly.compile(await r.arrayBuffer()));
 })().catch(e=>{ready=null;throw e;});await ready;
 const bytes=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0)),image=await decodeWebp(bytes.buffer);
 const png=encode({width:image.width,height:image.height,data:new Uint8Array(image.data.buffer,image.data.byteOffset,image.data.byteLength),channels:4,depth:8});
 return 'data:image/png;base64,'+posterBase64(png);
}
