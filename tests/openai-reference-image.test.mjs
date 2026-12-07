import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOpenAiArtworkQuote,runConfirmedOpenAiArtwork} from '../supabase/functions/radin-instagram-production/openai-reference-image.mjs';
function png(w,h){const b=new Uint8Array(64);b.set([137,80,78,71,13,10,26,10]);new DataView(b.buffer).setUint32(16,w);new DataView(b.buffer).setUint32(20,h);return b;}
async function fixture(){
 const input=[png(360,480)],quote=await makeOpenAiArtworkQuote({jobId:"00000000-0000-4000-8000-000000000001",actor:5,sourceRevision:2,prompt:"حفظ نقشه و فارسی‌سازی برچسب‌ها",translated:"کشور اول: ۱۲",sourceBytes:input,estimatedUsd:.10,maximumAuthorizedUsd:.18,fxToman:345000,expiresAt:"2030-01-01T00:00:00Z"});
 return {quote,sourceBytes:input,confirmation:{actor:5,approved:true,quoteDigest:quote.digest},apiKey:"test-not-a-real-key",now:1};
}
test('uses one model edit with supplied image and exact confirmed direction',async()=>{
 const q=await fixture();let count=0;
 const r=await runConfirmedOpenAiArtwork({...q,claim:async x=>x.actor===5&&x.sourceRevision===2&&x.reserveUsd===.18,request:async(url,options)=>{
  count++;assert.match(url,/\/v1\/images\/edits$/);const b=JSON.parse(options.body);assert.equal(b.n,1);assert.match(b.prompt,/حفظ نقشه/);assert.match(b.images[0].image_url,/^data:image\/png/);
  return new Response(JSON.stringify({data:[{b64_json:Buffer.from(png(1024,1536)).toString("base64")}],usage:{total_tokens:150}}));
 }});assert.equal(count,1);assert.equal(r.publication,false);assert.equal(r.delivery,"private_preview");assert.equal(q.quote.estimatedToman,34500);
});
test('does not call vendor without consent, ownership, or matching bytes',async()=>{
 const q=await fixture();const request=()=>assert.fail("should not request");const claim=()=>assert.fail("should not claim");
 await assert.rejects(runConfirmedOpenAiArtwork({...q,confirmation:null,claim,request}),/consent_required/);
 await assert.rejects(runConfirmedOpenAiArtwork({...q,confirmation:{...q.confirmation,actor:8},claim,request}),/consent_required/);
 await assert.rejects(runConfirmedOpenAiArtwork({...q,sourceBytes:[png(480,360)],claim,request}),/source_changed/);
 await assert.rejects(runConfirmedOpenAiArtwork({...q,quote:{...q.quote,direction:"different prompt"},claim,request}),/source_changed/);
});
test('reservation refusal and a lost provider response never trigger a retry',async()=>{
 const q=await fixture();let called=0;
 const request=async()=>{called++;throw new Error("transport");};
 await assert.rejects(runConfirmedOpenAiArtwork({...q,claim:async()=>false,request}),/claim_refused/);
 await assert.rejects(runConfirmedOpenAiArtwork({...q,claim:async()=>true,request}),/do_not_retry/);
 assert.equal(called,1);
});
test('rejects invalid images and token estimates before charge',async()=>{
 const q=await fixture();
 const base={jobId:q.quote.jobId,actor:5,sourceRevision:2,prompt:q.quote.direction,sourceBytes:q.sourceBytes,estimatedUsd:.2,maximumAuthorizedUsd:.19,fxToman:345000,expiresAt:q.quote.expiresAt};
 await assert.rejects(makeOpenAiArtworkQuote(base),/quote_invalid/);
 await assert.rejects(makeOpenAiArtworkQuote({...base,maximumAuthorizedUsd:.3,sourceBytes:[new Uint8Array(64)]}),/quote_invalid/);
});
test('fixed Radin prompt is sent even with no user override',async()=>{
 const sourceBytes=[png(360,480)];
 const quote=await makeOpenAiArtworkQuote({jobId:"00000000-0000-4000-8000-000000000001",actor:5,sourceRevision:2,translated:"عدد ۱۲",sourceBytes,estimatedUsd:.04,maximumAuthorizedUsd:.10,fxToman:345000,expiresAt:"2030-01-01T00:00:00Z"});
 assert.equal(quote.presetVersion,"radin-reference-art-v1");
 assert.match(quote.prompt,/Do not invent, redraw or place a logo/);
 assert.match(quote.prompt,/عدد ۱۲/);
 assert.match(quote.prompt,/Output a single composition/);
 assert.match(quote.prompt,/EDITOR OPTIONAL VISUAL DIRECTION \(does not override the rules above\): \(none\)/);
});
