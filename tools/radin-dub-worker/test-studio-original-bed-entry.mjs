import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../supabase/deployments/current/radin-video-studio-private/index.ts',import.meta.url),'utf8').replace(/^import .*;$/gm,'');
const id='11111111-2222-4333-8444-555555555555',actor='123456';
const sourcePath='ig/'+actor+'/clip.mp4', service='test-role',secret='test-webhook',render='r'.repeat(32),bed='b'.repeat(32);
const cfg={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:service,TELEGRAM_WEBHOOK_SECRET:secret,RADIN_ELEVENLABS_TEST_API_KEY:'fake',BOT_TOKEN:'fake',RADIN_RENDER_TOKEN:render,RADIN_CANARY_RENDER_TOKEN:bed,RADIN_STUDIO_ORIGINAL_BED_ENABLED:'1'};
const digest=async value=>Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const toId=value=>[value.slice(0,8),value.slice(8,12),value.slice(12,16),value.slice(16,20),value.slice(20,32)].join('-');
function harness(workerStatus,workerError,override={}){
 const rows=new Map(),fetches=[],pending=[];let handler,bedReady=false;
 const client={storage:{from(bucket){return {list:async()=>({data:bedReady&&bucket==='radin-studio-original-beds'?[{name:'original-bed.wav',id:'artifact',metadata:{size:100}}]:[]}),createSignedUrl:async()=>({data:{signedUrl:'source-signed'}}),createSignedUploadUrl:async()=>({data:{signedUrl:'bed-signed'}})};}},from(table){let key,details,patch;return {
 select(){return this;},eq(col,val){if(col==='id')key=val;if(col==='details')details=val;return this;},update(val){patch=val;return this;},
 async maybeSingle(){if(table==='video_persian_jobs')return {data:{actor_id:actor,source_path:sourcePath,duration:37,item_id:'n'}};if(table==='news_items')return {data:{id:'n'}};const row=rows.get(key);if(!patch)return {data:row};if(JSON.stringify(row?.details)!==details)return {data:null};rows.set(key,{...row,...patch});return {data:{id:key}};},
 async insert(row){if(rows.has(row.id))return {error:true};rows.set(row.id,row);return {};},async upsert(row){rows.set(row.id,row);return {};}
 };}};
 runInNewContext(source,{Deno:{serve:f=>handler=f,env:{get:k=>({...cfg,...override})[k]}},EdgeRuntime:{waitUntil:p=>pending.push(p)},createClient:()=>client,getStudioDraft:()=>({revision:1,style:'studio',text:'تست',characters:3}),ASYNC_STATES:[],Response,URL,TextEncoder,AbortSignal,crypto:webcrypto,console,fetch:async(url,params)=>{fetches.push({url,...params});return new Response(JSON.stringify({error:workerError}),{status:workerStatus});}});
 async function call(action,extra={}){const r=await handler(new Request('https://test.invalid',{method:'POST',headers:{authorization:'Bearer '+service,'x-radin-telegram-secret':secret},body:JSON.stringify({action,id,actor,music:'original',...extra})}));return {status:r.status,...await r.json()};}
 async function rowId(kind){const revision=await digest(JSON.stringify(['bxVBiHxj09PijwsG7yy8',1,'studio',sourcePath,'تست']));const base='private-studio/'+actor+'/'+id+'/'+revision.slice(0,24);return toId(await digest(base+'/'+kind));}
 async function seedResult(state){const key=await rowId('result');rows.set(key,{id:key,event_type:'radin_studio_private_result',actor,details:{state,job_id:id,music:'original'},item_id:'n'});}
 async function seedLock(kind){const key=await rowId(kind);rows.set(key,{id:key,event_type:'radin_studio_private_claim',actor,details:{kind,job_id:id},item_id:'n'});}
 return {call,fetches,ready:()=>bedReady=true,flush:()=>Promise.all(pending.splice(0)),seedResult,seedLock,state:()=>[...rows.values()].find(r=>r.event_type==='radin_studio_private_result')?.details};
}
test('original preview waits for private bed, isolates worker token, and resumes same quote',async()=>{
 const h=harness(202);const quote=await h.call('offer');
 assert.equal((await h.call('run',{token:quote.token})).state,'studio_bed_queued');assert.equal(h.fetches.length,0);
 await h.call('resume');await h.flush();
 assert.equal(h.state().state,'studio_bed_waiting');
 assert.match(h.fetches[0].url,/^https:\/\/radin-original-bed-canary-d10\.onrender\.com\/v1\/studio-bed$/);
 assert.equal(h.fetches[0].headers.authorization,'Bearer '+bed);
 assert.equal(JSON.parse(h.fetches[0].body).destination,'bed-signed');
 await h.call('resume');await h.flush();assert.equal(h.fetches.length,1);
 h.ready();await h.call('resume');await h.flush();assert.equal(h.state().state,'studio_bed_verified');
 assert.equal(JSON.parse(h.fetches[1].body).token,quote.token);
});
test('definite rejection stops before synthesis; shared worker credential is refused',async()=>{
 const h=harness(400,'invalid_request');const q=await h.call('offer');
 await h.call('run',{token:q.token});await h.call('resume');await h.flush();
 assert.equal(h.state().state,'studio_original_bed_failed');
 assert.equal(h.fetches.length,2);
 assert.equal((await harness(202,null,{RADIN_CANARY_RENDER_TOKEN:render}).call('offer')).status,503);
});
test('quota preflight failures become manually retryable only with the saved bed and no synthesis lock',async()=>{
 const ready=harness(202);await ready.seedResult('free_voice_quota_http_401');ready.ready();
 const readyOffer=await ready.call('offer');assert.equal(readyOffer.state,'ready');
 const locked=harness(202);await locked.seedResult('free_voice_quota_http_401');await locked.seedLock('synthesis');locked.ready();
 assert.equal((await locked.call('offer')).state,'free_voice_quota_http_401');
 const bedless=harness(202);await bedless.seedResult('free_voice_quota_http_401');
 assert.equal((await bedless.call('offer')).state,'free_voice_quota_http_401');
});
