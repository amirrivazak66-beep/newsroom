import {test} from 'node:test';import assert from 'node:assert/strict';
import {persianSrt,subtitleSvg,subtitleCues} from '../supabase/functions/_shared/video-persian-render.mjs';
import {validVideoTranslation,mp4Duration,processVideoPersian} from '../supabase/functions/_shared/video-persian-worker.mjs';
import {handleVideoPersian} from '../supabase/functions/_shared/video-persian-bot.mjs';
const segments=[{start:0,end:3,text:'Example speech.'},{start:4,end:7,text:'Second.'}];
test('subtitle times remain server-bound and markup cannot become executable subtitle content',()=>{
 const srt=persianSrt(segments,['این یک نمونه است.','جملهٔ دوم.']);assert.equal(subtitleCues(srt)[1].start,4);assert.throws(()=>persianSrt(segments,['<script>','x']));assert.throws(()=>persianSrt([{start:0,end:200}],['x']));assert.throws(()=>persianSrt(segments,['missing']));assert.match(subtitleSvg('این & آن'),/&amp;/);assert.match(subtitleSvg('متن فارسی'),/Vazirmatn/);
});
test('translation validation rejects missing cues, incomplete captions and non-Persian headline',()=>{
 const good={headline_fa:'ایمپلنت چگونه به استخوان متصل می‌شود؟',caption_fa:'این متن فارسی ترجمهٔ کپشن اصلی ویدیو است.',lines_fa:['این یک نمونه است.','جملهٔ دوم.']};assert.equal(validVideoTranslation(good,segments).lines_fa.length,2);for(const v of [{...good,lines_fa:['one']},{...good,headline_fa:'English headline'},{...good,caption_fa:''}])assert.throws(()=>validVideoTranslation(v,segments));
});
test('private video callback binds lookups to current actor and confirms only its own job',async()=>{
 const id='10000000-0000-4000-8000-000000000001',filters=[],sent=[],calls=[];
 const db={from:()=>({select(){return this},eq(k,v){filters.push([k,v]);return this},maybeSingle:async()=>({data:null})}),rpc:async(...a)=>{calls.push(a);return {data:true}}};
 await handleVideoPersian({db,telegram:async(m,p)=>{sent.push(p)},answerCallback:async()=>{},update:{callback_query:{id:'cb',data:'ig:fa:apply:'+id}},actor:'123',chat:{id:123},ownerIds:[],offerPosterChoice:()=>{throw Error('must not create cover')}});
 assert.ok(filters.some(([k,v])=>k==='actor_id'&&v==='123'));assert.equal(calls.length,0);assert.match(sent[0].text,/متعلق/);
});
test('worker does not transcribe media without an audio track',async()=>{
 const bytes=Buffer.alloc(8);bytes.writeUInt32BE(8);bytes.write('free',4);const writes=[];const db={storage:{from:()=>({download:async()=>({data:new Blob([bytes])})})},from:()=>({update(v){writes.push(v);return this},eq(){return this},then(r){r({})}})};
 await processVideoPersian({db,job:{id:'job',actor_id:123,source_path:'ig/123/file.mp4',state:'transcribing'},telegram:()=>{throw Error('no messages')},fetcher:()=>{throw Error('no provider')},env:()=>''});assert.equal(writes[0].state,'failed');
});
async function translationAttempt({attempts=0,status=200,network=false,invalid=false,duplicate=false,reverse=false}={}){
 const writes=[],usage=[],rpc=[],requests=[];const good={headline_fa:'ایمپلنت چگونه به استخوان متصل می‌شود؟',caption_fa:'این متن فارسی ترجمهٔ کپشن اصلی ویدیو است.',subtitle_cues:[{id:1,text:'این یک نمونه است.'},{id:2,text:'جملهٔ دوم.'}]};
 if(invalid)good.subtitle_cues=[{id:1,text:'فقط یک بخش'}];
 if(duplicate)good.subtitle_cues[1].id=1;
 if(reverse)good.subtitle_cues.reverse();
 const db={rpc:async(name,args)=>{rpc.push({name,args});return name==='reserve_ai_budget'?{data:{allowed:true,id:'reservation'}}:{data:true}},from:table=>({insert:async row=>{usage.push(row);return {}},update(v){writes.push(v);return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:{id:'job'}}),then(resolve){resolve({})}})};
 await processVideoPersian({db,job:{id:'job',actor_id:123,item_id:'item',state:'translating',translation_attempts:attempts,transcript:{text:'Sample speech',segments},caption_source:'English caption',source_path:'ig/123/sample.mp4'},telegram:()=>{throw Error('must not send')},env:()=> 'configured',fetcher:async(url,options)=>{requests.push({url,body:JSON.parse(options.body)});if(network)throw Error('timeout');return Response.json(status!==200?{error:{status:'UNAVAILABLE'}}:attempts?{choices:[{message:{content:JSON.stringify(good)}}],usage:{prompt_tokens:800,completion_tokens:500}}:{candidates:[{content:{parts:[{text:JSON.stringify(good)}]}}],usageMetadata:{promptTokenCount:500,candidatesTokenCount:500}},{status})}});
 return {writes,usage,rpc,requests};
}
test('only explicit busy refusal queues one retry; network uncertainty stops',async()=>{
 const busy=await translationAttempt({status:503});assert.equal(busy.requests.length,1);assert.equal(busy.writes.at(-1).state,'transcribed');assert.equal(busy.writes.at(-1).translation_attempts,1);
 const unknown=await translationAttempt({network:true});assert.equal(unknown.requests.length,1);assert.equal(unknown.writes.at(-1).state,'unknown');assert.ok(unknown.rpc.some(r=>r.name==='finish_ai_budget'&&r.args.p_state==='unknown'));
});
test('bounded fallback records real token estimate within the combined approval cap',async()=>{
 const r=await translationAttempt({attempts:1});assert.equal(r.requests.length,1);assert.match(r.requests[0].url,/api.openai.com/);assert.equal(r.requests[0].body.max_tokens,4096);assert.equal(r.writes.at(-1).state,'translated');assert.equal(r.usage[0].provider,'openai');assert.equal(r.usage[0].estimated_cost_usd,.00042);assert.ok(r.usage[0].estimated_cost_usd+.0091<.02);
});
test('malformed provider translation retains response before validation and requires manager repair; schema fixes exact cue count',async()=>{const r=await translationAttempt({invalid:true});assert.equal(r.requests.length,1);const config=r.requests[0].body.generationConfig;assert.equal(config.responseJsonSchema.properties.subtitle_cues.minItems,segments.length);assert.equal(config.responseJsonSchema.properties.subtitle_cues.maxItems,segments.length);const receipt=r.writes.find(v=>v.translation_receipt);assert.ok(receipt.translation_receipt.text.includes('فقط یک بخش'));assert.equal(r.writes.at(-1).state,'failed');assert.equal(r.writes.at(-1).error_code,'video_translation_invalid');assert.equal(r.usage[0].raw_usage.validation_error,'video_translation_invalid');assert.equal(r.usage[0].cost_known,false);assert.equal(r.writes.some(v=>v.state==='transcribed'),false);});

test('indexed responses map out-of-order cues without dropping content and reject duplicate ids',async()=>{
 const good=await translationAttempt({reverse:true});
 assert.deepEqual(good.writes.at(-1).translation.lines_fa,['این یک نمونه است.','جملهٔ دوم.']);
 const bad=await translationAttempt({duplicate:true});
 assert.equal(bad.writes.at(-1).state,'failed');
 assert.equal(bad.writes.at(-1).error_code,'video_translation_invalid');
 assert.equal(bad.requests.length,1);
});
