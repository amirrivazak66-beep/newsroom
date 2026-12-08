import test from 'node:test';
import assert from 'node:assert/strict';
import {privateNarrationPreviewReader} from '../supabase/functions/_shared/radin-narration-preview.mjs';

const actor='12345678', id='01234567-abcd-efab-0123-456789abcdef', itemId='01234567-abcd-efab-0123-456789abcded';
const job={id,item_id:itemId,actor_id:actor,state:'review',source_revision:3,style_revision:1,rendered_style_revision:1,
 output_path:'subtitles/'+id+'/style-1.mp4',output_file_id:'private-receipt',duration:42,
 transcript:{segments:[{start:0.1,end:1.123}]},translation:{lines_fa:['متن ذخیره‌شده']}};
const item={id:itemId,telegram_chat_id:actor,published:false,scheduled_at:null,publication_state:'idle',editorial_revision:3,review_status:'pending'};
function fixture({video=job,news=item}={}) {
 const reads=[];
 const db={from(table){
   reads.push(table);
   return {select(){return this;},eq(col,val){reads.push([col,val]);return this;},
    async maybeSingle(){return {data:table==='video_persian_jobs'?video:news,error:null};}};
 }};
 return {reads,read:privateNarrationPreviewReader({db,authorizedActor:actor})};
}
test('reads only saved private subtitles from the exact current preview',async()=>{
 const {read,reads}=fixture();
 const result=await read({actor,jobId:id});
 assert.deepEqual(result.lines,[{text:'متن ذخیره‌شده',startMs:100,endMs:1123}]);
 assert.equal(result.sourceRevision,3);
 assert.equal(result.renderedStyleRevision,1);
 assert.equal(result.output_file_id,undefined);
 assert.ok(reads.some(([col,val])=>col==='actor_id'&&val===actor));
});
test('wrong actor is rejected before any database read',async()=>{
 const {read,reads}=fixture();
 await assert.rejects(read({actor:'12345679',jobId:id}),/narration_preview_not_current/);
 assert.equal(reads.length,0);
});
test('rejects stale style, changed source, unpublished work in the queue, and absent Telegram receipt',async()=>{
 for(const data of [
   {video:{...job,rendered_style_revision:0}},{video:{...job,output_file_id:null}},
   {video:{...job,output_path:'subtitles/another/private.mp4'}},
   {news:{...item,editorial_revision:4}},{news:{...item,published:true}},
   {news:{...item,scheduled_at:'2026-12-10'}},{news:{...item,publication_state:'queued'}}
 ]) await assert.rejects(fixture(data).read({actor,jobId:id}),/narration_preview_not_current/);
});
