import fs from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
globalThis.crypto ||= webcrypto;
const s=fs.readFileSync(new URL('../supabase/deployments/archive/radin-instagram-production-v25/index.ts',import.meta.url),'utf8');
const read=s.replace(/^import .+;\n/gm,'');
const fakeID='11111111-1111-1111-1111-111111111111',jobID='22222222-2222-2222-2222-222222222222';
const photoSha='a'.repeat(64),actor=123;
const photo={file_id:'poster',type:'photo',render_version:'user-approved-artwork-v1',sha256:photoSha};
const job={id:jobID,item_id:fakeID,actor_id:actor,state:'applied',source_revision:1,output_count:1,outputs:[photo],copy:{posters:[{}],caption:'تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین'}};
const item={id:fakeID,telegram_chat_id:actor,editorial_revision:2,review_status:'approved',instagram_media:[{file_id:'poster'}]};
const api=new Function(read.split('Deno.serve(')[0]+'\nreturn {nativeStorySource,approvedStoryBytes};')();
assert.equal(api.nativeStorySource(item,[job],actor),job);
assert.equal(api.nativeStorySource({...item,editorial_revision:3},[job],actor),null);
assert.equal(api.nativeStorySource({...item,instagram_media:[{file_id:'other'}]},[job],actor),null);
assert.equal(api.nativeStorySource(item,[job],456),null);
assert.equal(api.nativeStorySource(item,[{...job,outputs:[{...photo,sha256:'bad'}]}],actor),null);
for(const filename of ['Buffett','Focus']){
 // A PNG header fixture tests the release proof; full PNGs are checked in preflight.
 const bytes=Buffer.alloc(40); Buffer.from('89504e470d0a1a0a','hex').copy(bytes);
 bytes.writeUInt32BE(1080,16); bytes.writeUInt32BE(1920,20); bytes.write(filename,33);
 const story={approved:true,poster_sha256:photoSha,source_revision:1,sha256:createHash('sha256').update(bytes).digest('hex'),png_base64:bytes.toString('base64')};
 const receipt={manual_artwork:{approved:true,sha256:photoSha,instagram_story:story}};
 assert.deepEqual(Buffer.from(await api.approvedStoryBytes(job,receipt)),bytes);
 await assert.rejects(api.approvedStoryBytes(job,{manual_artwork:{approved:true,sha256:photoSha}}),/story_approved_asset_missing/);
 await assert.rejects(api.approvedStoryBytes(job,{manual_artwork:{...receipt.manual_artwork,instagram_story:{...story,source_revision:2}}}),/story_approved_asset_invalid/);
 await assert.rejects(api.approvedStoryBytes(job,{manual_artwork:{...receipt.manual_artwork,instagram_story:{...story,sha256:'b'.repeat(64)}}}),/story_approved_asset_invalid/);
 await assert.rejects(api.approvedStoryBytes(job,{manual_artwork:{...receipt.manual_artwork,instagram_story:{...story,poster_sha256:'b'.repeat(64)}}}),/story_approved_asset_invalid/);
 let assembled, sent=0, itemReads=0;
 const db={rpc:async()=>({data:true}),from:(table)=>({select:(fields)=>{
  const query={eq:()=>query,in:()=>query,order:()=>query,limit:async()=>({data:[job]}),maybeSingle:async()=>({data:table==='news_items'?(itemReads++,item):{provider_receipt:receipt}})};
  if(table==='telegram_assistants')query.eq=async()=>({data:[]});
  return query;
 }})};
 const env={SUPABASE_URL:'https://test',SUPABASE_SERVICE_ROLE_KEY:'key',TELEGRAM_WEBHOOK_SECRET:'secret',ADMIN_USER_IDS:'123',BOT_TOKEN:'fake'};
 new Function('Deno','createClient','fetch',read)({env:{get:k=>env[k]},serve:f=>assembled=f},()=>db,async(url,o)=>{
  assert.ok(url.endsWith('/sendDocument'));assert.equal(o.body.get('chat_id'),'123');
  assert.deepEqual(Buffer.from(await o.body.get('document').arrayBuffer()),bytes);sent++;
  return new Response(JSON.stringify({ok:true,result:{chat:{type:'private',id:123},document:{file_id:'story',file_size:bytes.length},message_id:1}}));
 });
 const call=(headers)=>assembled(new Request('https://mock',{method:'POST',headers,body:JSON.stringify({action:'story_package',actor,id:fakeID})}));
 const cron=await call({'x-radin-cron-secret':'cron'});assert.equal(cron.status,403);assert.equal(sent,0);
 const paired=await call({authorization:'Bearer key','x-radin-telegram-secret':'secret'});assert.equal(paired.status,200);
 assert.equal((await paired.json()).publication,false);assert.equal(sent,1);assert.equal(itemReads,2);
}
console.log('Story gate: real PNGs, published Telegram revision linkage, stale/wrong actor/asset rejection, and private paired click passed.');
