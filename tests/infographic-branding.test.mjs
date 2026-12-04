import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
import jpeg from 'jpeg-js';import {decode as decodePng} from 'fast-png';
import {infographicBrandPixels,INFOGRAPHIC_BRANDING_VERSION} from '../supabase/functions/radin-infographic-studio/branding.mjs';import {RADIN_INFOGRAPHIC_LOGO_BASE64,RADIN_INFOGRAPHIC_CONTACTS_BASE64} from '../supabase/functions/radin-infographic-studio/radin-logo.mjs';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-infographic-studio/branding-codec.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,''));
const render=vm.runInNewContext(source+'\nrenderRadinInfographic',{jpeg,decodePng,infographicBrandPixels,INFOGRAPHIC_BRANDING_VERSION,RADIN_INFOGRAPHIC_LOGO_BASE64,RADIN_INFOGRAPHIC_CONTACTS_BASE64,TextDecoder,TextEncoder,Uint8Array,atob});
test('logo is entirely below original content; text/image pixels are preserved exactly before encoding',()=>{
 const width=320,height=480,data=Uint8Array.from({length:width*height*4},(_,i)=>i%256),logo=decodePng(Buffer.from(RADIN_INFOGRAPHIC_LOGO_BASE64,'base64')),r=infographicBrandPixels({width,height,data},logo);
 assert.equal(r.width,width);assert.ok(r.height>height);assert.deepEqual(r.data.subarray(0,data.length),data);assert.ok(r.logoBounds.y>=height);assert.ok(r.logoBounds.x+r.logoBounds.width<width);assert.ok(r.logoBounds.y+r.logoBounds.height<=r.height);
});
test('encoded result is a valid JPEG, marked once; applying branding again adds no second logo/footer',()=>{
 const width=320,height=480,data=new Uint8Array(width*height*4).fill(200),input=jpeg.encode({width,height,data},90).data;
 const r=render(input),decoded=jpeg.decode(r.bytes,{useTArray:true});assert.equal(decoded.width,width);assert.ok(decoded.height>height);assert.equal(r.version,INFOGRAPHIC_BRANDING_VERSION);const twice=render(r.bytes);assert.equal(twice.bytes,r.bytes);assert.equal(jpeg.decode(twice.bytes).height,decoded.height);
});
test('infographic route alone adds Radin branding and customer branding keeps its existing behavior',()=>{
 const s=readFileSync(new URL('../supabase/functions/radin-infographic-studio/index.ts',import.meta.url),'utf8');assert.ok(s.includes('decorateImage:brand?undefined:renderRadinInfographic'));
 assert.ok(!readFileSync(new URL('../supabase/functions/radin-graphic-worker/index.ts',import.meta.url),'utf8').includes('renderRadinInfographic'));
});
// Offline fixture of the already approved cached image; no AI request.
if(process.env.RENDER_RADIN_PREVIEW==='1'){
 const input=new Uint8Array(readFileSync('/tmp/banner-without-status.jpg')),start=Date.now(),r=render(input);writeFileSync('/tmp/banner-with-radin-logo.jpg',r.bytes);console.log(JSON.stringify({render_ms:Date.now()-start,bytes:r.bytes.length,width:jpeg.decode(r.bytes).width,height:jpeg.decode(r.bytes).height}));
}
test('approved contact strip contains exact addresses; v1 footer upgrades to v2 without increasing the canvas twice',()=>{
 const svg=readFileSync(new URL('../bot/media_watermark/assets/infographic-contacts.svg',import.meta.url),'utf8');assert.ok(svg.includes('@RadinNews'));assert.ok(svg.includes('khabarradin.ir'));
 const width=320,height=528,encoded=jpeg.encode({width,height,data:new Uint8Array(width*height*4).fill(230)},90).data,label=new TextEncoder().encode('radin-infographic-footer-v1'),v1=new Uint8Array(encoded.length+label.length+4);v1.set(encoded.subarray(0,2));v1.set([255,254,0,label.length+2],2);v1.set(label,6);v1.set(encoded.subarray(2),6+label.length);const upgraded=render(v1);assert.equal(upgraded.version,'radin-infographic-footer-v2');assert.equal(jpeg.decode(upgraded.bytes).height,height);
});
