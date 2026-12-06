import test from 'node:test';
import assert from 'node:assert/strict';
import {narrationDisplayChoices,playApprovedVoiceSample,narrationPublicQuote} from '../supabase/functions/_shared/radin-narration-display.mjs';
const clip={id:'8f97954a-33ed-4db4-b0f5-a648ee22c321',locale:'fa-IR',seconds:5,approved:true,telegramFileId:'secret_sample_file_id'};
const opts={serviceSlot:1,voiceSlot:2};
const setup=()=>({hoosha:{ready:true,label:'Hoosha',voices:['openai-voice'],quote:()=>{throw Error('paid quote called');},synthesize:()=>{throw Error('paid generation called');},publicSlot:1,publicVoices:{'openai-voice':{slot:2,preview:clip}}}});
test('labels expose neither provider names nor storage or voice identifiers',()=>{
 const rows=JSON.stringify(narrationDisplayChoices(setup()));
 assert.doesNotMatch(rows,/hoosha|openai|secret_sample/i); assert.match(rows,/نمونهٔ رایگان/);
 assert.match(narrationPublicQuote(setup(),opts,{provider:'hoosha',voice:'openai-voice',maxToman:27000}),/۲۷٬۰۰۰ تومان/);
 assert.throws(()=>narrationPublicQuote(setup(),opts,{provider:'other',voice:'openai-voice',maxToman:27000}),/mismatch/);
});
test('sample uses approved stored asset, does not call either provider method',async()=>{
 const done=await playApprovedVoiceSample(setup(),opts,{actor:'123',readApprovedSample:async id=>{assert.equal(id,clip.id);return clip;},sendPrivate:async args=>args});
 assert.equal(done.chatId,'123');assert.equal(done.fileId,clip.telegramFileId);assert.doesNotMatch(done.caption,/hoosha|openai/i);
});
test('missing approval, duplicate slots, or different sample are not usable',async()=>{
 const reg=setup();reg.other={...reg.hoosha};assert.deepEqual(narrationDisplayChoices(reg),[]);
 await assert.rejects(playApprovedVoiceSample(setup(),opts,{actor:'123',readApprovedSample:async()=>({...clip,approved:false}),sendPrivate:async()=>{throw Error('must not send');}}),/sample_unavailable/);
});
