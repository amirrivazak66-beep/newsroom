import {test} from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {planPersianNarration,narrationPlanHash,verifyNarrationConsent,composeTimedNarrationWav,synthesizeApprovedPersianBlock} from '../supabase/functions/_shared/video-persian-narration.mjs';
function tone(ms,volume=2000){
 const n=ms*24, wav=new Uint8Array(44+n*2),v=new DataView(wav.buffer);
 for(const [i,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])wav.set(new TextEncoder().encode(s),i);
 v.setUint32(4,wav.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
 v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,n*2,true);
 for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(volume*Math.sin(i*2*Math.PI*440/24000)),true);
 return wav;
}
const sample={segments:[{start:.75,end:2.2,text:'Do not use source'},{start:2.3,end:3.5},{start:5.5,end:7.4}],lines:['برای تمرین، ۵ دقیقه','وقت بگذارید.','نتیجه را یادداشت کنید.'],duration:8};
const plan=planPersianNarration(sample);
const consent=await (async()=>({confirmed:true,voice:plan.voice,maxCharacters:plan.characters,planHash:await narrationPlanHash(plan,3)}))();
test('same reviewed Persian words, numbers, order, and real pause; no source or caption narration',()=>{
 assert.equal(plan.blocks.length,2);
 assert.equal(plan.blocks[0].text,'برای تمرین، ۵ دقیقه وقت بگذارید.');
 assert.equal(plan.blocks[1].startMs,5500);
 assert.ok(plan.blocks.every(x=>!x.text.includes('source')));
 assert.throws(()=>planPersianNarration({...sample,lines:['الف']}),/source_invalid/);
 assert.throws(()=>planPersianNarration({...sample,segments:[{start:0,end:2.2},{start:1,end:3.5},{start:5.5,end:7.4}]}),/timing_needs_review/);
 assert.throws(()=>planPersianNarration({...sample,lines:['one','دو','سه']}),/text_invalid/);
});
test('new style revision, text, voice, or character count requires new consent',async()=>{
 await verifyNarrationConsent(plan,3,consent);
 await assert.rejects(verifyNarrationConsent(plan,4,consent),/consent_required/);
 await assert.rejects(verifyNarrationConsent(planPersianNarration({...sample,lines:['برای تمرین، ۶ دقیقه',...sample.lines.slice(1)]}),3,consent),/consent_required/);
 await assert.rejects(verifyNarrationConsent(plan,3,{...consent,voice:'fa-IR-FaridNeural'}),/consent_required/);
 await assert.rejects(verifyNarrationConsent(plan,3,{...consent,maxCharacters:1}),/consent_required/);
});
test('PCM matches video length, preserves silences, rejects overrun or empty speech',()=>{
 const clips=[tone(1800),tone(1200)],wav=composeTimedNarrationWav(plan,clips),v=new DataView(wav.buffer);
 assert.equal(v.getUint32(40,true),8*48000);
 assert.equal(v.getInt16(44+4*48000,true),0);
 assert.equal(v.getInt16(44+5*48000,true),0);
 assert.notEqual(v.getInt16(44+5500*48+2,true),0);
 assert.throws(()=>composeTimedNarrationWav(plan,[tone(3000),clips[1]]),/fit_needs_review/);
 assert.throws(()=>composeTimedNarrationWav(plan,[tone(500,0),clips[1]]),/narration_silent/);
 assert.throws(()=>composeTimedNarrationWav(plan,[clips[0]]),/clips_invalid/);
 if(process.env.RADIN_FIXTURE_WAV)writeFileSync(process.env.RADIN_FIXTURE_WAV,wav);
});
test('SSML cannot be injected and no external call happens without a matched reserve and consent',async()=>{
 const p=planPersianNarration({...sample,lines:['متن <break time="10s"/>','ادامه دارد','یادداشت کنید']});
 const c={confirmed:true,voice:p.voice,maxCharacters:p.characters,planHash:await narrationPlanHash(p,1)};
 const base={plan:p,revision:1,consent:c,index:0,region:'westeurope',key:'test-key'};
 let requests=0;
 const fetcher=async(url,o)=>{requests++;assert.equal(url,'https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1');assert.equal(o.redirect,'error');assert.ok(o.body.includes('&lt;break time=&quot;10s&quot;/&gt;'));assert.ok(!o.body.includes('<break'));return new Response(tone(1500));};
 await assert.rejects(synthesizeApprovedPersianBlock({...base,fetcher}),/reservation_required/);assert.equal(requests,0);
 const claim={state:'reserved',planHash:c.planHash,index:0};await synthesizeApprovedPersianBlock({...base,fetcher,claim});assert.equal(requests,1);
 let failures=0;await assert.rejects(synthesizeApprovedPersianBlock({...base,claim,fetcher:async()=>{failures++;throw Error('timeout');}}),/unknown_no_retry/);assert.equal(failures,1);
 await assert.rejects(synthesizeApprovedPersianBlock({...base,claim,fetcher:async()=>new Response('',{status:429})}),/provider_quota/);
});

import {planFromSubtitlePreview,runNarrationPilotStep} from '../supabase/functions/_shared/video-narration-pilot.mjs';
test('uses the edited subtitle preview and refuses wrong actor, source revision, pending publication or stale render',async()=>{
 const id='12345678-9123-4123-a123-123456789012';
 const item={id,telegram_chat_id:123,published:false,publication_state:'idle',editorial_revision:7};
 const job={id,item_id:id,actor_id:123,state:'review',source_revision:7,style_revision:3,rendered_style_revision:3,output_path:'subtitles/'+id+'/style-3.mp4',duration:8,
   translation:{lines_fa:['ترجمه اولیه','متن قبلی','سوم']},transcript:{segments:sample.segments},subtitle_edits:{lines:sample.lines,segments:sample.segments}};
 const source=await planFromSubtitlePreview({job,item,actor:123});
 assert.equal(source.plan.blocks[0].text,'برای تمرین، ۵ دقیقه وقت بگذارید.');
 await assert.rejects(planFromSubtitlePreview({job,item,actor:1234}),/preview_needs_review/);
 await assert.rejects(planFromSubtitlePreview({job,item:{...item,editorial_revision:8},actor:123}),/preview_needs_review/);
 await assert.rejects(planFromSubtitlePreview({job:{...job,rendered_style_revision:2},item,actor:123}),/preview_needs_review/);
 await assert.rejects(planFromSubtitlePreview({job,item:{...item,published:true},actor:123}),/preview_needs_review/);
});
test('job synthesizes at most one new block each visit and reuses stored clips without paying twice',async()=>{
 const source={plan,planHash:consent.planHash,styleRevision:3,sourceRevision:7};
 const stored=new Map();let calls=0;
 const props={source,consent:{...consent,sourceRevision:7},loadBlock:({index})=>stored.get(index),
  claimBlock:({planHash,index})=>({state:'reserved',planHash,index}),saveBlock:({planHash,index,bytes})=>(stored.set(index,{state:'ready',planHash,index,bytes}),true),
  recordOutcome:()=>{},services:{region:'westeurope',key:'test',fetcher:async()=>{calls++;return new Response(tone(650));}}};
 assert.deepEqual(await runNarrationPilotStep(props),{state:'block_ready',index:0});
 assert.deepEqual(await runNarrationPilotStep(props),{state:'block_ready',index:1});
 assert.equal((await runNarrationPilotStep(props)).state,'audio_ready');assert.equal(calls,2);
 stored.set(1,{state:'unknown'});
 await assert.rejects(runNarrationPilotStep(props),/pending_or_unknown/);assert.equal(calls,2);
});
