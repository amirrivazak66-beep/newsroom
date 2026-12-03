import {test} from 'node:test';import assert from 'node:assert/strict';
import {renderPersianCloud,persianSrt} from '../supabase/functions/_shared/video-persian-render.mjs';import {processVideoPersian} from '../supabase/functions/_shared/video-persian-worker.mjs';
const id='10000000-0000-4000-8000-000000000001';
const box=(t,b)=>{const a=Buffer.alloc(b.length+8);a.writeUInt32BE(a.length);a.write(t,4);b.copy(a,8);return a;};
const track=kind=>box('trak',box('mdia',box('hdlr',Buffer.concat([Buffer.alloc(8),Buffer.from(kind),Buffer.alloc(4)]))));const bytes=box('moov',Buffer.concat([track('soun'),track('vide')]));
test('cue batches checkpoint without uploading a partial video; final output contains all earlier layers',async()=>{
 const uploads=[];class Resvg{getBBox(){return {x:0,width:100}}render(){return {asPng:()=>new Uint8Array([1,2]),free(){}}}free(){}}
 const env=k=>({CLOUDINARY_CLOUD_NAME:'test',CLOUDINARY_API_KEY:'123',CLOUDINARY_API_SECRET:'testsecret'})[k];
 const fetcher=async(url,o)=>{if(url.endsWith('/usage'))return Response.json({credits:{usage:0,limit:100}});if(url.includes('/upload')){uploads.push({id:o.body.get('public_id'),transformation:o.body.get('transformation')});return Response.json({public_id:o.body.get('public_id'),version:1,format:'mp4'});}return new Response(bytes);};
 const srt=persianSrt([{start:0,end:1},{start:1,end:2},{start:2,end:3}],['اول','دوم','سوم']),options={env,fetcher,revision:2,batchSize:1,assetsLoader:async()=>({Resvg,font:new Uint8Array(),regular:new Uint8Array()})};
 const first=await renderPersianCloud(bytes,srt,id,options);assert.equal(first.pending,true);assert.equal(first.progress.next,1);assert.equal(uploads.length,1);
 const second=await renderPersianCloud(bytes,srt,id,{...options,progress:first.progress});assert.equal(second.progress.next,2);assert.equal(uploads.length,2);
 const third=await renderPersianCloud(bytes,srt,id,{...options,progress:second.progress});assert.equal(third.progress.next,3);assert.equal(uploads.length,3);
 const fourth=await renderPersianCloud(bytes,srt,id,{...options,progress:third.progress});assert.ok(fourth.progress.asset);assert.equal(uploads.length,4);
 const fifth=await renderPersianCloud(bytes,srt,id,{...options,progress:fourth.progress});assert.ok(fifth instanceof Uint8Array);assert.equal(uploads.length,4);const t=uploads.at(-1).transformation;for(let i=0;i<3;i++)assert.ok(t.includes('cue_'+i));assert.ok(uploads[1].id.endsWith('cue_1'));
 const reset=await renderPersianCloud(bytes,srt,id,{...options,revision:3,progress:first.progress});assert.equal(reset.progress.next,1);assert.ok(uploads.at(-1).id.includes('/style3/'));
});
test('worker saves render checkpoint and returns to rendering queue without model calls',async()=>{
 const writes=[];const db={storage:{from:()=>({download:async path=>({data:path.startsWith('ig/')?new Blob([bytes]):null}),upload(){throw Error('partial video must not be stored')}})},from:()=>({update(v){writes.push(v);return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:{id}})})};
 await processVideoPersian({db,job:{id,actor_id:123,state:'rendering',source_path:'ig/123/source.mp4',style_revision:2,duration:3,transcript:{segments:[{start:0,end:3}]},translation:{lines_fa:['متن']}},telegram(){throw Error('no premature preview')},fetcher(){throw Error('no model calls')},render:async(b,s,id,o)=>{assert.equal(o.batchSize,1);return {pending:true,progress:{next:1,revision:2}}}});assert.equal(writes.at(-1).state,'translated');assert.deepEqual(writes.at(-1).render_progress,{next:1,revision:2,recoveries:0});
});
