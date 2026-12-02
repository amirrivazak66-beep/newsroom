import {test} from 'node:test';import assert from 'node:assert/strict';
import {instagramUrl,instagramCdnUrl,normalizeInstagramPost,instagramPublicationPlan} from '../supabase/functions/_shared/instagram-media.mjs';
import {apifyInstagramStart,apifyInstagramPoll} from '../supabase/functions/_shared/instagram-provider.mjs';
import {publishInstagramAlbum,publishInstagramSiteThumbnail} from '../supabase/functions/_shared/instagram-album-publication.mjs';
import {handleInstagramBot} from '../supabase/functions/_shared/instagram-bot.mjs';
import {publicSourceFetch} from '../supabase/functions/_shared/public-fetch.ts';
const link=instagramUrl('https://www.instagram.com/reel/ABC123xyz/?igsh=tracking&img_index=2');
test('only direct HTTPS Instagram posts/reels accepted; share tracking and slide offsets do not create new identities',()=>{
 assert.deepEqual(link,{shortcode:'ABC123xyz',url:'https://www.instagram.com/p/ABC123xyz/'});
 for(const u of ['http://instagram.com/p/ABC123xyz/','https://instagram.com.evil.test/p/ABC123xyz/','https://instagram.com/stories/user/123/','https://instagram.com/profile/','https://user:pass@instagram.com/p/ABC123xyz/'])assert.throws(()=>instagramUrl(u));
 for(const u of ['https://127.0.0.1/a','https://cdninstagram.com.evil.test/a','https://cdninstagram.com:8443/a','http://cdninstagram.com/a'])assert.throws(()=>instagramCdnUrl(u));
});
test('carousel must be complete and source/author must match; blocked outlets are rejected',()=>{
 const child={type:'Image',displayUrl:'https://x.cdninstagram.com/photo.jpg'};
 const p={shortCode:link.shortcode,type:'Sidecar',ownerUsername:'news_allowed',caption:'متن کامل و روشن خبر',childPosts:[child,{type:'Video',videoUrl:'https://x.fbcdn.net/video.mp4',displayUrl:child.displayUrl}]};
 assert.deepEqual(normalizeInstagramPost([p],link).media.map(m=>m.type),['photo','video']);assert.throws(()=>normalizeInstagramPost([{...p,childPosts:[]}],link));assert.throws(()=>normalizeInstagramPost([{...p,ownerUsername:'iranintl'}],link));for(const name of ['iranintltv','iraninternationaltv','radio.farda','manototv'])assert.throws(()=>normalizeInstagramPost([{...p,ownerUsername:name}],link));assert.throws(()=>normalizeInstagramPost([{...p,shortCode:'other',url:'https://www.instagram.com/p/DIFFERENT/'}],link));
});
const payload=(n=11,body='متن کامل خبر')=>({title:'تیتر خبر',body,source_name:'@news_allowed',instagram_mode:'original',instagram_media:Array.from({length:n},(_,i)=>({index:i,type:i%2?'video':'photo',file_id:'telegram_file_'+i}))});
test('11 mixed slides split 9+2, preserve order, and long caption is fully carried by replies',()=>{
 const p=instagramPublicationPlan(payload(), '@RadinNews');assert.deepEqual(p.map(x=>x.body.media.length),[9,2]);assert.equal(p[1].body.media[1].media,'telegram_file_10');
 const long='خبر😀 & <متن> '.repeat(400),plan=instagramPublicationPlan(payload(2,long),'@RadinNews');assert.ok(plan.length>1);assert.ok(plan.filter(x=>x.method==='sendMessage').every(x=>x.body.text.length<=4096));assert.ok(plan.at(-1).body.text.includes('@RadinNews'));assert.throws(()=>instagramPublicationPlan({...payload(),instagram_media:[{type:'photo',index:0,file_id:'https://evil'}]},'@RadinNews'));
});
test('provider uses server bearer, one canonical URL and bounded run cost; polling never starts a second run',async()=>{
 const calls=[];const id='abcdefghijklmnopq';const fetcher=async(url,o)=>{calls.push({url,o});return new Response(JSON.stringify({data:{id}}));};assert.equal(await apifyInstagramStart(link.url,'secret',.01,{fetcher}),id);assert.ok(!calls[0].url.includes('secret'));assert.equal(calls[0].o.headers.authorization,'Bearer secret');assert.equal(JSON.parse(calls[0].o.body).resultsLimit,1);assert.match(calls[0].url,/maxTotalChargeUsd=0.01/);
 const p=await apifyInstagramPoll(id,link.url,'secret',{fetcher:async(url,o)=>{assert.ok(!o.method);return new Response(JSON.stringify({data:{status:'RUNNING'}}));}});assert.equal(p.state,'pending');
 assert.equal(p.cost,null,'missing provider billing is unknown, never zero');
});
test('partial album/network/receipt uncertainty stops sending and never repeats earlier slides',async()=>{
 for(const fail of ['network','receipt','reject']){
  const calls=[],writes=[];let updates=0;const db={from:()=>({insert:async d=>{writes.push(d);return {}},update(d){updates++;return {eq(){return this},then(resolve){resolve(fail==='receipt'&&updates===1?{error:'db_down'}:{})}}}})};
  const r=await publishInstagramAlbum(db,{attempt_id:'attempt',payload:payload(11),destination:'@RadinNews'},'test',{fetcher:async(url,o)=>{calls.push(JSON.parse(o.body));if(calls.length===2){if(fail==='network')throw Error('timeout');return new Response(JSON.stringify({ok:false}),{status:400});}return new Response(JSON.stringify({ok:true,result:Array.from({length:9},(_,i)=>({message_id:100+i}))}));}});
  assert.equal(r.state,'unknown');assert.ok(calls.length<=2);assert.equal(r.message_id,100);if(calls.length===2)assert.equal(calls[1].reply_parameters.message_id,100);
 }
});
test('unconfigured feature never calls a provider; non-staff cannot enable it',async()=>{
 const calls=[];let sql=0;const base={db:{from(){sql++;throw Error('unexpected DB access')}},telegram:async(name,body)=>{calls.push(body)},answerCallback:async()=>{},staffIds:['1','2'],ownerIds:['1'],botToken:'test',providerKey:'',waitUntil:()=>{},offerPosterChoice:async()=>{},deliverPreview:async()=>{}};
 assert.equal(await handleInstagramBot({...base,update:{message:{from:{id:2},chat:{id:2,type:'private'},text:link.url}}}),true);assert.equal(sql,0);assert.match(calls[0].text,/هنوز متصل نیست/);
 await handleInstagramBot({...base,update:{message:{from:{id:3},chat:{id:3,type:'private'},text:'/instagram enable'}}});assert.equal(sql,0);
});
test('download request that prohibits redirects never follows a CDN redirect',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('redirect',{status:302,headers:{location:'https://example.com/elsewhere'}})};
 try{await assert.rejects(publicSourceFetch('https://x.cdninstagram.com/photo',{redirect:'error'},async()=>['8.8.8.8']),/source_redirect_disallowed/);assert.equal(calls,1);}finally{globalThis.fetch=old;}
});
test('published site thumbnail uses durable public copy while originals remain private',async()=>{
 const id='10000000-0000-4000-8000-000000000001',writes=[],buckets=[];
 const db={
  from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{id,actor_id:123,media:[{type:'photo',storage_path:'ig/123/'+id+'/0.jpg'}]}}),update(value){writes.push(value);return {eq(){return this},then(resolve){resolve({})}}}}),
  storage:{from:bucket=>{
   buckets.push(bucket);
   return {download:async()=>({data:new Blob(['safe'],{type:'image/jpeg'})}),upload:async()=>({}),getPublicUrl:()=>({data:{publicUrl:'https://storage.example/public/permanent.jpg'}})};
  }}
 };

 await publishInstagramSiteThumbnail(db,id,{instagram_mode:'original'});assert.deepEqual(writes,[{image_url:'https://storage.example/public/permanent.jpg'}]);assert.ok(buckets.includes('instagram-imports'));assert.ok(buckets.includes('radin-graphics'));
});
test('explicit first-send 429 can retry safely; no media have been sent',async()=>{
 const db={from:()=>({insert:async()=>({}),update(){return {eq(){return this},then(resolve){resolve({})}}}})};
 const r=await publishInstagramAlbum(db,{attempt_id:'attempt',payload:payload(2),destination:'@RadinNews'},'test',{fetcher:async()=>new Response(JSON.stringify({ok:false,parameters:{retry_after:27}}),{status:429})});assert.equal(r.state,'failed');assert.equal(r.retryable,true);assert.equal(r.retry_seconds,27);assert.equal(r.message_id,null);
});
