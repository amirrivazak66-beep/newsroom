import {test} from 'node:test';import assert from 'node:assert/strict';
import {handleStudioAssetRepair} from '../supabase/functions/radin-infographic-studio/asset-repair.mjs';
import {readFileSync} from 'node:fs';
const id='11111111-1111-4111-8111-111111111111',base='https://test.supabase.co',job={id,item_id:id,actor_id:123,state:'ready',updated_at:'2026-12-04T20:00:00Z',fingerprint:'abc',output_url:base+'/storage/v1/object/public/radin-graphics/infographics/'+id+'-'+'b'.repeat(32)+'.jpg',source_id:id,source_kind:'album',input_snapshot:{slides:[1]}};
const payload={action:'install_reviewed_asset',job_id:id,fingerprint:'abc',expected_url:job.output_url,jpeg_base64:btoa(String.fromCharCode(255,216,255,1))};
function setup({allowed=true,changed=false,sourceChanged=false}={}){const writes=[],uploads=[],audits=[],rpc=[];return {writes,uploads,audits,rpc,db:{rpc:async(name,p)=>{rpc.push(name);return {data:name==='verify_radin_cron_secret'?allowed:sourceChanged?{}:job.input_snapshot}},from:table=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:changed?{...job,state:'unknown'}:job}),update(v){writes.push(v);return {eq(){return this},select(){return this},maybeSingle:async()=>({data:{id}})}},insert:async row=>{audits.push(row);return {}}}),storage:{from:()=>({download:async()=>({data:new Blob([Uint8Array.from([255,216,255,1])])}),upload:async(path,bytes,options)=>{uploads.push({path,bytes,options});return {}},getPublicUrl:path=>({data:{publicUrl:base+'/storage/v1/object/public/radin-graphics/'+path}})})}}};}
const req=body=>new Request(base,{method:'POST',headers:{'x-radin-cron-secret':'internal-secret'},body:JSON.stringify(body)});
test('maintenance credential cannot start AI; unauthenticated, stale and changed-source repairs fail closed',async()=>{
 for(const opts of [{allowed:false},{changed:true},{sourceChanged:true}]){const r=setup(opts);const response=await handleStudioAssetRepair(req(payload),{db:r.db,base});assert.ok(response.status>=400);assert.equal(r.uploads.length,0);assert.equal(r.writes.length,0);}
 const r=setup();const response=await handleStudioAssetRepair(req({...payload,action:'run'}),{db:r.db,base});assert.equal(response.status,400);assert.deepEqual(r.rpc,['verify_radin_cron_secret']);assert.equal(r.writes.length,0);
});
test('reviewed asset updates only cached URL with a new hash path and audit, no publication or budget changes',async()=>{
 const r=setup();const response=await handleStudioAssetRepair(req(payload),{db:r.db,base});assert.equal(response.status,200);assert.equal((await response.json()).ok,true);assert.match(r.uploads[0].path,new RegExp('^infographics/'+id+'-[a-f0-9]{32}\\.jpg$'));assert.equal(r.uploads[0].options.upsert,false);assert.deepEqual(Object.keys(r.writes[0]).sort(),['output_url','updated_at']);assert.equal(r.audits[0].details.new_ai_calls,0);assert.equal(r.audits[0].details.budget_holds_unchanged,true);
});
test('studio titles no longer inject workflow status on the graphic',()=>{
 const code=readFileSync(new URL('../supabase/functions/radin-infographic-studio/core.mjs',import.meta.url),'utf8');assert.ok(!code.includes('بنر ارسالی (تأیید نشده):'));assert.ok(code.includes('generateInfographic({title:job.extraction.title'));
});

test('branding a cached asset uses the supplied compositor without invoking image generation',async()=>{
 const r=setup();let calls=0;const response=await handleStudioAssetRepair(req({...payload,action:'brand_existing_asset',jpeg_base64:undefined}),{db:r.db,base,brandImage:bytes=>{calls++;assert.equal(bytes[0],255);return {bytes:Uint8Array.from([255,216,255,2])}}});assert.equal(response.status,200);assert.equal(calls,1);assert.equal(r.uploads[0].bytes[3],2);assert.equal(r.audits[0].details.operation,'brand_existing_asset');
 const fail=setup();const failed=await handleStudioAssetRepair(req({...payload,action:'brand_existing_asset',jpeg_base64:undefined}),{db:fail.db,base,brandImage:()=>{throw Error('decode failure')}});assert.equal(failed.status,503);assert.equal(fail.writes.length,0);assert.equal(fail.uploads.length,0);
});
