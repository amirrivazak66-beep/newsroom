import {test} from 'node:test';import assert from 'node:assert/strict';
import {infographicPublicationUrl,prepareInfographicPublication,publishInfographic,infographicReplyCaption} from '../supabase/functions/_shared/infographic-publication.mjs';
const project='https://project.example',itemId='c8a5effe-74a7-4354-8084-1f323bd9cfaf',url=project+'/storage/v1/object/public/radin-graphics/infographics/'+itemId+'-abc.jpg';
function fixture({state='pending',rejected=false,send,saveError=false,sourceName=null,published=true,receipts=[{destination:"@RadinNews",telegram_message_id:321}]}={}){
 let row={id:itemId,item_id:itemId,image_url:url,caption:'متن کامل خبر\n@RadinNews',channel_id:'@RadinNews',state,attempt_token:'token'},claims=0;const calls=[];
 const db={rpc:async(name,args)=>{if(name==='register_infographic_publication')return {data:{id:itemId,channel_id:args.p_channel,state:row.state}};claims++;if(!['pending','failed'].includes(row.state))return {data:[]};row.state='sending';return {data:[{...row}]}},from(table){let fields;return {select(){return this},eq(){return this},order(){return this},limit:async()=>({data:receipts}),maybeSingle:async()=>({data:table==='news_items'?{id:itemId,title:'خبر',source_name:sourceName,published,review_status:rejected?'rejected':'pending'}:table==='bot_settings'?{channel_username:'@RadinNews'}:{state:row.state}}),update(value){fields=value;return this},then(resolve){if(!saveError)Object.assign(row,fields);resolve({error:saveError?{code:'db'}:null})}}}};
 const telegram=async(method,body)=>{calls.push({method,body});if(send)return send();return {response:{ok:true,status:200},result:{ok:true,result:{message_id:999}}}};
 return {db,telegram,calls,row:()=>row};
}
test('asset URLs cannot leave project storage, include query credentials or point to other item',async()=>{
 assert.equal(infographicPublicationUrl(url,project),url);
 for(const bad of ['https://evil.example/'+url,'http://project.example/storage/v1/object/public/radin-graphics/infographics/a.jpg',url+'?token=bad',url+'#bad'])assert.throws(()=>infographicPublicationUrl(bad,project));
 const f=fixture();await assert.rejects(prepareInfographicPublication({db:f.db,itemId:'other',imageUrl:url,projectUrl:project,actorId:1,captionBuilder:()=>''}),/mismatch/);
});
test('publication sends the exact infographic snapshot and caption once; repeated click never sends again',async()=>{
 const f=fixture();let r=await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(r.status,'sent');assert.equal(f.calls.length,1);assert.equal(f.calls[0].method,'sendPhoto');assert.equal(f.calls[0].body.photo,url);assert.match(f.calls[0].body.caption,/https:\/\/t.me\/RadinNews\/321/);assert.ok(f.calls[0].body.caption.endsWith('متن کامل خبر\n@RadinNews'));assert.deepEqual(f.calls[0].body.reply_parameters,{message_id:321,allow_sending_without_reply:false});assert.equal(f.row().telegram_message_id,999);
 r=await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(r.status,'sent');assert.equal(f.calls.length,1);
});
test('timeout is unknown and cannot be blindly retried',async()=>{
 const f=fixture({send:()=>{throw Error('timeout')}});assert.equal((await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project})).status,'unknown');
 await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(f.calls.length,1);
});
test('rejected stories are blocked and explicit Telegram rejection can be retried',async()=>{
 const denied=fixture({rejected:true});assert.equal((await publishInfographic({db:denied.db,telegram:denied.telegram,publicationId:itemId,projectUrl:project})).status,'failed');assert.equal(denied.calls.length,0);
 const f=fixture({send:()=>({response:{ok:false,status:403},result:{ok:false}})});assert.equal((await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project})).status,'failed');assert.equal(f.row().state,'failed');
});
test('successful Telegram send with failed receipt storage does not invite repeat posting',async()=>{
 const f=fixture({saveError:true});assert.equal((await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project})).status,'unknown');assert.equal(f.row().state,'sending');
 await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(f.calls.length,1);
});

test('old prepared captions using prohibited sources cannot reach Telegram',async()=>{
 const f=fixture();f.row().caption='زمینه: رادیو فردا گزارش داد. https://radiofarda.com/a/report';
 const result=await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(result.status,'blocked');assert.equal(f.calls.length,0);assert.equal(f.row().last_error,'blocked_source_policy');
});

test('source metadata blocks a prohibited original outlet even when its name was removed from the caption',async()=>{
 const f=fixture({sourceName:'Iran International'});assert.equal((await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project})).status,'blocked');assert.equal(f.calls.length,0);
});

test('missing, unpublished or other-channel original never sends a standalone infographic',async()=>{
 for(const options of [{published:false},{receipts:[]},{receipts:[{destination:'@OtherNews',telegram_message_id:321}]},{receipts:[{destination:'@RadinNews',telegram_message_id:0}]}]){
 const f=fixture(options);const r=await publishInfographic({db:f.db,telegram:f.telegram,publicationId:itemId,projectUrl:project});assert.equal(r.status,'failed');assert.equal(f.calls.length,0);assert.equal(f.row().last_error,'original_news_not_published');
 }
});
test('caption identifies original, escapes title, supports private channels and refuses truncation',()=>{
 const s=infographicReplyCaption('متن کامل','<خبر>','-100123456',42);assert.match(s,/https:\/\/t.me\/c\/123456\/42/);assert.match(s,/&lt;خبر&gt;/);assert.ok(s.endsWith('متن کامل'));
 assert.throws(()=>infographicReplyCaption('الف'.repeat(1024),'خبر','@RadinNews',42),/too_long/);
});
