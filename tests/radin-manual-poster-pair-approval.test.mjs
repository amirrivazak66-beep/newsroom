import fs from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
globalThis.crypto ||= webcrypto;
const s=fs.readFileSync(new URL('../supabase/deployments/archive/radin-instagram-production-v28/index.ts',import.meta.url),'utf8');
const read=s.replace(/^import .+;\n/gm,'').split('Deno.serve(')[0];
// Minimal PNG headers exercise the receipt contract; pre-deploy test used both full artwork PNGs.
function stamp(w,h) {const b=Buffer.alloc(40);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;}
const story=stamp(1080,1920),poster=stamp(1080,1350);
const hash=b=>createHash('sha256').update(b).digest('hex');
const h=hash(poster), d=hash(story);
const itemId='11111111-1111-1111-1111-111111111111',jobId='22222222-2222-2222-2222-222222222222', actor=123;
const j={id:jobId,state:'review',updated_at:'2026-12-06T22:00:00Z',actor_id:actor,item_id:itemId,source_revision:1,output_count:1,copy:{caption:'کپشن تأییدشده برای نمونه'},provider_receipt:{manual_artwork:{approved:true,sha256:h,png_base64:poster.toString('base64'),telegram_caption:'کپشن تأییدشده برای نمونه'}}};
const proof={approved:true,source_revision:1,poster_sha256:h,sha256:d,png_base64:story.toString('base64')};
const good=structuredClone(j);good.provider_receipt.manual_artwork.instagram_story=proof;
const dbWrites=[];let calls=[];
const db={from:()=>({update:val=>(dbWrites.push(val),{
 eq(){return this;},select(){return this;},maybeSingle:async()=>({data:{id:jobId}}),
})}),rpc:async()=>({data:{job:j}}),storage:{from:()=>({upload:async()=>({}),getPublicUrl:()=>({data:{publicUrl:'https://mock/story'}})})}};
const f=async (url,o)=>{
 calls.push(url.split('/').at(-1));
 if(url.endsWith('/sendPhoto'))return new Response(JSON.stringify({ok:true,result:{photo:[{file_id:'poster'}],message_id:123,caption:'کپشن تأییدشده برای نمونه'}}));
 if(url.endsWith('/sendMessage')){assert.ok(o.body.includes('insta:export'));return new Response('{}');}
 throw new Error('unexpected external operation');
};
const a=new Function('fetch',read+'\nreturn {deliverApprovedArtwork,approvedStoryForPosterRelease,pairedStoryDisclosedReady,publicPosterView};')(f);
await assert.rejects(a.deliverApprovedArtwork({db,job:j,botToken:'test'}),/approved_artwork_story_pair_required/);
assert.deepEqual(dbWrites,[]);assert.deepEqual(calls,[]);
for(const wrong of [{...proof,source_revision:2},{...proof,poster_sha256:'a'.repeat(64)},{...proof,sha256:'b'.repeat(64)},{...proof,approved:false}]){
 const draft=structuredClone(j);draft.provider_receipt.manual_artwork.instagram_story=wrong;
 await assert.rejects(a.deliverApprovedArtwork({db,job:draft,botToken:'test'}),/story_approved_asset_/);
}
assert.deepEqual(dbWrites,[]);assert.deepEqual(calls,[]);
const telegramOnly=structuredClone(j);telegramOnly.provider_receipt.manual_artwork.telegram_only=true;
assert.equal(await a.approvedStoryForPosterRelease(telegramOnly,h),null);
const result=await a.deliverApprovedArtwork({db,job:good,botToken:'test'});
assert.equal(result.publication,false);assert.deepEqual(calls,['sendPhoto','sendMessage']);
const saved=dbWrites.find(x=>x.state==='ready');assert.equal(saved.provider_receipt.manual_artwork.instagram_story.sha256,d);
assert.equal(saved.provider_receipt.manual_artwork.png_base64,undefined);
const view={...good,...saved};assert.ok(a.pairedStoryDisclosedReady(view));a.publicPosterView(view);
assert.equal(view.story_ready,true);assert.equal(view.provider_receipt,undefined);
console.log('Verified pair gate, stale/hash mismatch, receipt retention, explicit opt-out, and no document/public distribution before click.');
