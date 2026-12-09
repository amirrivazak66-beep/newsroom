import test from 'node:test';
import assert from 'node:assert/strict';
import {POSTER_COPY_SCHEMA,posterReadContract,posterCopyFromReceipt,executePosterRead} from '../supabase/functions/radin-instagram-production/core.mjs';

const id='22222222-2222-2222-2222-222222222222';
const job={id,item_id:id,actor_id:123,cap_usd:1,output_count:1,input_snapshot:{caption:'روایت تصویری یک رویداد',source_caption:'',media:Array.from({length:10},(_,i)=>({type:'photo',storage_path:`ig/123/${id}/${i+1}.jpg`}))}};
const slide=index=>({index,text:'متن خوانده‌شدهٔ همین اسلاید',unreadable:false,visual_description:''});
const copy={slides:job.input_snapshot.media.map((_,i)=>slide(i+1)),posters:[{source_index:1,headline:'یک روایت تصویری',body:'ترکیب یافته‌های مهم آلبوم در یک پوستر',highlight:'',highlight_label:'روایت تصویری',photo_top:.1,photo_bottom:.6}],caption:'این کپشن، روایت کامل آلبوم را یک‌جا ارائه می‌کند.'};
const receipt=(x=copy)=>({status:'completed',usage:{input_tokens:100,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(x)}]}]});
test('album contract requires exactly ten read slots and one design',()=>{
 const {format,instructions}=posterReadContract(10,1);
 const {slides,posters}=format.schema.properties;
 assert.deepEqual([slides.minItems,slides.maxItems,posters.minItems,posters.maxItems],[10,10,1,1]);
 assert.equal(posters.items.properties.source_index.maximum,10);
 assert.ok(slides.items.required.includes('visual_description'));
 assert.match(instructions,/whole album/);
 assert.equal(POSTER_COPY_SCHEMA.schema.properties.slides.minItems,undefined);
 assert.equal(posterReadContract(1,1).format.schema.properties.slides.maxItems,1);
 assert.equal(posterReadContract(10,3).format.schema.properties.posters.maxItems,3);
 assert.throws(()=>posterReadContract(11,1),/poster_count_invalid/);
});
test('saved receipt cannot pass with a missing or dishonest reading slot',()=>{
 assert.equal(posterCopyFromReceipt(receipt(),job).posters.length,1);
 assert.throws(()=>posterCopyFromReceipt(receipt({...copy,slides:[slide(1)]}),job),/poster_slide_coverage_incomplete/);
 assert.throws(()=>posterCopyFromReceipt(receipt({...copy,slides:copy.slides.map((s,i)=>i===9?slide(9):s)}),job),/poster_slide_unreadable/);
 assert.throws(()=>posterCopyFromReceipt(receipt({...copy,slides:copy.slides.map((s,i)=>i===9?{...s,unreadable:true}:s)}),job),/poster_slide_unreadable/);
 const blankSlides=copy.slides.map((s,i)=>i===0?s:{...s,text:'  ',visual_description:'  '});
 assert.throws(()=>posterCopyFromReceipt(receipt({...copy,slides:blankSlides}),job),/poster_slide_coverage_incomplete/);
 const photoOnly=[...copy.slides.slice(0,9),{index:10,text:'',unreadable:false,visual_description:'تصویر جمعیت در میدان شهر'}];
 assert.equal(posterCopyFromReceipt(receipt({...copy,slides:photoOnly}),job).slides.length,10);
 const olderSlides=copy.slides.map(({visual_description,...slide})=>slide);
 assert.equal(posterCopyFromReceipt(receipt({...copy,slides:olderSlides}),job).slides.length,10);
});
test('one paid-read boundary sends all ten images and never retries a short result', async()=>{
 const writes=[],calls=[];
 const op={eq(){return this},select(){return this},single:async()=>({data:{id}}),maybeSingle:async()=>({data:{id}})};
 const db={storage:{from:()=>({download:async()=>({data:new Blob([Uint8Array.of(255,216,255)])})})},from:table=>({insert:value=>{writes.push({table,value});return op},update:value=>{writes.push({table,value});return op}})};
 const partial=copy.slides.map((s,i)=>i===0?s:{...s,text:''});
 await executePosterRead({db,job,key:'mock',request:async(_,init)=>{calls.push(JSON.parse(init.body));return {ok:true,json:async()=>receipt({...copy,slides:partial})}}});
 assert.equal(calls.length,1);
 const sent=calls[0];
 assert.equal(sent.input[0].content.filter(x=>x.type==='input_image').length,10);
 assert.equal(sent.text.format.schema.properties.slides.minItems,10);
 assert.equal(sent.text.format.schema.properties.posters.maxItems,1);
 assert.ok(writes.some(x=>x.table==='instagram_poster_jobs'&&x.value.provider_receipt));
 assert.ok(writes.some(x=>x.table==='instagram_poster_jobs'&&x.value.error_code==='poster_slide_coverage_incomplete'&&x.value.state==='failed'));
});
