import test from 'node:test';
import assert from 'node:assert/strict';
import {availableNarrationServices,makeNarrationQuote,confirmNarrationQuote,runSelectedNarration} from '../supabase/functions/_shared/radin-narration-consent.mjs';
function fixture(){
 const actor='12345', jobId='10000000-0000-4000-8000-000000000001';
 const preview={actor,jobId,chatType:'private',state:'review',publicationState:'idle',sourceRevision:1,styleRevision:2,renderedStyleRevision:2,lines:[{startMs:0,endMs:2000,text:'آزمایش صدای فارسی'}]};
 let price=1300, call=0, alternate=0, offer, queued=false, taken=false, breaks=false;
 const service={ready:true,label:'سرویس آزمایشی',voices:['voice1'],quote:async()=>({maxToman:price,tariffVersion:'v1',validUntil:Date.now()+100000}),
 synthesize:async()=>{call++;if(breaks)throw Error('timeout');return {bytes:new Uint8Array(44),mime:'audio/wav'};}};
 const registry={primary:service,alternative:{...service,synthesize:async()=>{alternate++;}},offline:{...service,ready:false}};
 const fq={actor,preview,provider:'primary',voice:'voice1',registry,persist:async q=>{offer=q;return true;}};
 const cf={actor,confirmed:true,registry,openQuote:async()=>offer,readPreview:async()=>preview,claim:async()=>{if(queued)return false;queued=true;return true;}};
 const run={registry,readPreview:async()=>preview,claimGeneration:async()=>{if(taken)return false;taken=true;return true;},saveAudio:async()=>true,stop:async()=>{}};
 return {registry,fq,cf,run,price:x=>price=x,breaks:()=>breaks=true,counts:()=>[call,alternate]};
}
test('only connected services; neither default selection nor offline fallback',async()=>{
 const f=fixture();assert.deepEqual(availableNarrationServices(f.registry).map(x=>x.id),['primary','alternative']);
 await assert.rejects(makeNarrationQuote({...f.fq,provider:undefined}),/selection_required/);
 await assert.rejects(makeNarrationQuote({...f.fq,provider:'offline'}),/unavailable/);
 assert.deepEqual(f.counts(),[0,0]);
});
test('shows selected service price; rejects no confirmation and wrong owner',async()=>{
 const f=fixture(), q=await makeNarrationQuote(f.fq);
 assert.equal(q.maxToman,1300);assert.equal(q.provider,'primary');
 await assert.rejects(confirmNarrationQuote({...f.cf,quoteId:q.id,confirmed:false}),/explicit_confirmation/);
 await assert.rejects(confirmNarrationQuote({...f.cf,quoteId:q.id,actor:'5678'}),/unconfirmed_or_expired/);
 assert.deepEqual(f.counts(),[0,0]);
});
test('rejects expired, stale revision, changed text or price',async()=>{
 const f=fixture(),q=await makeNarrationQuote(f.fq), a={...f.cf,quoteId:q.id};
 await assert.rejects(confirmNarrationQuote({...a,now:q.expiresAt}),/expired/);
 await assert.rejects(confirmNarrationQuote({...a,readPreview:async()=>({...f.fq.preview,sourceRevision:5})}),/preview_changed/);
 await assert.rejects(confirmNarrationQuote({...a,readPreview:async()=>({...f.fq.preview,lines:[{startMs:0,endMs:2000,text:'نوشته دیگر'}]})}),/preview_changed/);
 f.price(2000);await assert.rejects(confirmNarrationQuote(a),/price_changed/);
});
test('duplicate confirm and duplicate execution call the selected provider at most once',async()=>{
 const f=fixture(),q=await makeNarrationQuote(f.fq);
 const both=await Promise.allSettled([1,2].map(()=>confirmNarrationQuote({...f.cf,quoteId:q.id})));
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);assert.deepEqual(f.counts(),[0,0]);
 const jobs=await Promise.allSettled([1,2].map(()=>runSelectedNarration({...f.run,job:{...q,state:'queued'}})));
 assert.equal(jobs.filter(x=>x.status==='fulfilled').length,1);assert.deepEqual(f.counts(),[1,0]);
});
test('provider timeout stops without switching or making another paid call',async()=>{
 const f=fixture(),q=await makeNarrationQuote(f.fq);await confirmNarrationQuote({...f.cf,quoteId:q.id});f.breaks();
 const a={...f.run,job:{...q,state:'queued'}};
 await assert.rejects(runSelectedNarration(a),/stopped_no_retry/);
 await assert.rejects(runSelectedNarration(a),/already_claimed/);assert.deepEqual(f.counts(),[1,0]);
});
