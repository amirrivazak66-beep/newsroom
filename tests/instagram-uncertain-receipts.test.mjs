import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {instagramPublicationPlan} from '../supabase/functions/_shared/instagram-media.mjs';
import {publishInstagramAlbum} from '../supabase/functions/_shared/instagram-album-publication.mjs';

const mirror=readFileSync(new URL('../supabase/deployments/current/radin-publish-news/index.ts',import.meta.url),'utf8');
const start=mirror.indexOf('async function publishInstagramAlbum(');
const end=mirror.indexOf('// Only an already-published item',start);
assert.ok(start>=0&&end>start);
const bundled=new Function('instagramPublicationPlan','return '+mirror.slice(start,end).trim())(instagramPublicationPlan);
const payload={title:'تیتر خبر',body:'متن ویدیو',source_name:'@allowed_news',instagram_media:[
 {index:0,type:'photo',file_id:'telegram_photo_12345'},{index:1,type:'photo',file_id:'telegram_photo_23456'},
]};
const claim={attempt_id:'test',payload,destination:'@RadinNews'};
const cases=[
 ['transport',async()=>{throw new Error('test network error')},'instagram_send_transport_uncertain'],
 ['unreadable',()=>new Response('<html>upstream proxy</html>',{status:502}),'instagram_send_response_unreadable'],
 ['upstream',()=>Response.json({ok:false},{status:503}),'instagram_send_upstream_uncertain'],
 ['receipt shape',()=>Response.json({ok:true,result:[{message_id:7}]}),'instagram_send_receipt_invalid'],
];
for(const [impl,publish] of [['shared',publishInstagramAlbum],['deployment',bundled]]){
 test(impl+' distinguishes uncertain sends and never sends again',async()=>{
  for(const [name,response,code] of cases){
   const writes=[];let calls=0;
   const db={from:()=>({insert:async d=>{writes.push(d.state);return{}},update(d){writes.push(d.state);return{eq(){return this},then(resolve){resolve({})}};}})};
   const out=await publish(db,claim,'fake',{fetcher:async()=>{calls++;return response()}});
   assert.equal(out.state,'unknown',name);assert.equal(out.error,code,name);assert.notEqual(out.retryable,true,name);
   assert.equal(calls,1,name);assert.deepEqual(writes,['sending','unknown'],name);
  }
 });
}
