import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
import decodeWebp,{init as initWebp} from '@jsquash/webp/decode.js';import {encode,decode} from 'fast-png';
import {posterImageGeometry,posterBase64} from '../supabase/functions/radin-instagram-production/core.mjs';
test('real lossless WebP is decoded locally to nonblank PNG before SVG composition, without cloud processing',async()=>{
 const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-instagram-production/image-codec.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,''));let calls=0;
 const context={decodeWebp,initWebp,encode,posterImageGeometry,posterBase64,Uint8Array,DataView,atob,btoa,WebAssembly,AbortSignal,fetch:async url=>{calls++;assert.equal(url,'https://unpkg.com/@jsquash/webp@1.5.0/codec/dec/webp_dec.wasm');return new Response(readFileSync(new URL('./node_modules/@jsquash/webp/codec/dec/webp_dec.wasm',import.meta.url)));}};
 vm.runInNewContext(source,context);const webp='data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvH8AHAAdQiiKXov+BiOh/AAA=';
 const out=await context.renderablePosterImage(webp);assert.ok(out.startsWith('data:image/png;base64,'));const image=decode(Buffer.from(out.split(',')[1],'base64'));assert.equal(image.width,32);assert.equal(image.height,32);assert.equal(image.data[0],200);assert.equal(image.data[1],20);assert.equal(calls,1);
 assert.equal(await context.renderablePosterImage(out),out);assert.equal(calls,1);
});
