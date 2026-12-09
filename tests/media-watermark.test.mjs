import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {watermarkTransform,cloudSignature,wmBoundedBytes,watermarkMagic} from '../supabase/functions/_shared/media-watermark.mjs';
test('overlay fixed size, opacity, safe margins; no AI transformation',()=>{
 for(const t of ['image']){const s=watermarkTransform(t);assert.match(s,/w_0.14,o_75/);assert.match(s,/g_south_east,x_0.10,y_0.22/);assert.doesNotMatch(s,/gen_|e_/);}
 assert.match(watermarkTransform('video'),/w_0\.20,o_75/);assert.match(watermarkTransform('video'),/g_north_east,x_0.05,y_0.05/);assert.doesNotMatch(watermarkTransform('video'),/g_south/);assert.throws(()=>watermarkTransform('raw'));assert.match(watermarkTransform('video'),/f_mp4,vc_h264,ac_aac/);
});
test('upload signature canonical sorted params',async()=>{const p={timestamp:12,type:'authenticated',overwrite:'false',public_id:'test'};assert.equal(await cloudSignature(p,'secret'),createHash('sha256').update('overwrite=false&public_id=test&timestamp=12&type=authenticatedsecret').digest('hex'));});
test('bounded downloads reject excessive declared and streamed length',async()=>{await assert.rejects(wmBoundedBytes(new Response('abcd',{headers:{'content-length':'100'}}),5));await assert.rejects(wmBoundedBytes(new Response('abcdef'),5));assert.equal((await wmBoundedBytes(new Response('abc'),5)).length,3);await assert.rejects(wmBoundedBytes(new Response('',{status:403}),5));});
test('reject HTML, validate PNG and MP4 magic',()=>{assert.equal(watermarkMagic(new TextEncoder().encode('<html>'),'image'),false);assert.equal(watermarkMagic(Uint8Array.from([137,80,78,71,13,10,26,10]),'image'),true);assert.equal(watermarkMagic(new TextEncoder().encode('1234ftypmp42'),'video'),true);});
