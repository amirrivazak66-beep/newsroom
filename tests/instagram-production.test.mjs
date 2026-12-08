import {test} from 'node:test';import assert from 'node:assert/strict';
import {handleInstagramProduction,instagramProductionMarkup} from '../supabase/functions/_shared/instagram-production-bot.mjs';
import {validatePosterCopy,buildReproductionPoster,posterImageGeometry} from '../supabase/functions/radin-instagram-production/core.mjs';
import {instagramSafeFooterTransform} from '../supabase/functions/_shared/media-watermark.mjs';
const id='10000000-0000-4000-8000-000000000001';
async function run(data,{actor=123,active=true,group=false,result={}}={}){
 const sent=[],calls=[],background=[],previews=[];const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{id,title:'خبر مسکن',telegram_chat_id:actor,publication_state:'idle',fx_toman:303000,instagram_media:[{},{}]}})})};
 await handleInstagramProduction({db,telegram:async(m,p)=>{sent.push(p);return {result:{ok:true}}},answerCallback:async()=>{},update:{callback_query:{id:'cb',data,from:{id:actor},message:{chat:{id:group?-1:actor,type:group?'group':'private'}}}},staffIds:active?[String(actor)]:[],botToken:'test',waitUntil:p=>background.push(p),deliverPreview:async(...a)=>previews.push(a),request:async body=>{calls.push(body);return typeof result==='function'?result(body,calls.length):result}});await Promise.all(background);return {sent,calls,previews};
}
test('manager and assistant each see three paths; menus and watermark planning have no side effects',async()=>{
 for(const actor of [123,269401462]){const r=await run('igp:menu:'+id,{actor});assert.equal(r.sent[0].reply_markup.inline_keyboard.length,3);assert.equal(r.calls.length,0);}
 const plan=await run('igp:watermark:'+id);assert.equal(plan.calls.length,0);assert.match(plan.sent[0].text,/این روش تشخیص هوشمند متن یا چهره نیست/);assert.ok(plan.sent[0].reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='igp:wmconfirm:'+id));
 for(const opts of [{active:false},{group:true}])assert.equal((await run('igp:direct:'+id,opts)).calls.length,0);
 for(const b of instagramProductionMarkup(id).inline_keyboard.flat())assert.ok(Buffer.byteLength(b.callback_data)<=64);
});
test('direct original reel bypasses cover selection, AI and watermark request; old original button uses same route',async()=>{
 for(const cb of ['igp:direct:'+id,'ig:mode:'+id+':original']){const r=await run(cb,{result:{item_id:id}});assert.deepEqual(r.calls,[{actor:123,action:'direct',id,count:1}]);assert.equal(r.previews.length,1);}
 const r=await run('igp:wmconfirm:'+id,{result:{item_id:id}});assert.equal(r.calls[0].action,'watermark');
});
test('quote is in toman and does not run OCR, reading/render/apply each require separate buttons',async()=>{
 const job={id,item_id:id,state:'quoted',output_count:1,cap_usd:.026,input_snapshot:{title:'تیتر خبر',media:[{},{}]}};
 const q=await run('igp:quote:'+id+':2',{result:{job}});assert.deepEqual(q.calls[0],{actor:123,action:'quote',id,count:1});assert.match(q.sent[0].text,/۷٬۸۷۸ تومان/);assert.doesNotMatch(q.sent[0].text,/\$/);assert.ok(q.sent[0].reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='igp:read:'+id));
 const status=await run('igp:status:'+id,{result:{job:{...job,state:'unknown',error_code:'worker_interrupted_no_automatic_retry'}}});assert.equal(status.calls[0].action,'status');assert.equal(status.calls.length,1);assert.match(status.sent[0].text,/خودکار تکرار نمی‌شود/);
});
test('poster copy combines caption numbers and all image transcripts, rejects unreadable slides and invented numbers',()=>{
 const job={input_snapshot:{media:[{}],caption:'رشد قیمت ۱۵۳ درصد در دوره ۱۲ماهه',source_caption:''},output_count:1},value={slides:[{index:1,text:'منطقه ۶ تهران؛ رشد قیمت مسکن',unreadable:false}],posters:[{source_index:1,headline:'منطقه ۶ تهران در صدر رشد مسکن',body:'رشد ۱۵۳ درصدی در دوره ۱۲ماهه',highlight:'۱۵۳٪',highlight_label:'رشد قیمت مسکن',photo_top:.1,photo_bottom:.6}],caption:'منطقه ۶ رشد ۱۵۳ درصدی در دوره ۱۲ماهه دارد.'};
 assert.deepEqual(validatePosterCopy(value,job),value);assert.throws(()=>validatePosterCopy({...value,caption:'رشد ۹۹۹ درصدی مسکن'},job),/number_not_in_source/);assert.throws(()=>validatePosterCopy({...value,slides:[{...value.slides[0],unreadable:true}]},job),/slide_unreadable/);
 const png=Buffer.alloc(24);png[0]=137;png[1]=80;png.writeUInt32BE(1408,16);png.writeUInt32BE(1760,20);const data='data:image/png;base64,'+png.toString('base64');assert.deepEqual(posterImageGeometry(data),{width:1408,height:1760});
 const svg=buildReproductionPoster({poster:value.posters[0],imageData:data,index:1,count:1});assert.match(svg,/منطقه ۶/);assert.match(svg,/۱۵۳٪/);assert.match(svg,/khabarradin.ir/);assert.ok(!svg.includes('preserveAspectRatio="none"'));assert.ok(!svg.includes('اینفوگرافیک'));const wide=buildReproductionPoster({poster:{...value.posters[0],highlight:'۱۵۳٪ قیمت مسکن'},imageData:data,index:1,count:1});assert.match(wide,/>۱۵۳٪<\/text>/);assert.doesNotMatch(wide,/textLength|lengthAdjust/);
});
test('watermark reserves an external band and constrains logo to that band in images and videos',()=>{for(const kind of ['image','video']){const t=instagramSafeFooterTransform(kind);assert.match(t,/c_pad.*h_1.16/);assert.match(t,/l_newsroom:radin-safe-footer-v2,c_fit,fl_relative,w_1.0,h_0.132/);assert.match(t,/fl_layer_apply,g_south\//);assert.ok(t.indexOf('c_pad')<t.indexOf('l_newsroom'));}});

test('carousel progress offers explicit render-only continuation without repeating paid reading',async()=>{const job={id,item_id:id,output_count:2,input_snapshot:{media:[{},{}]},outputs:[{}],copy:{posters:[{headline:'تیتر خبر',body:'متن خبر کامل',highlight:''}],caption:'کپشن کامل خبر'}};let r=await run('igp:render:'+id,{result:{job:{...job,state:'review'}}});assert.deepEqual(r.calls.map(c=>c.action),['render']);assert.match(r.sent.at(-1).text,/1 از 2/);assert.ok(r.sent.at(-1).reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='igp:render:'+id));r=await run('igp:render:'+id,{result:{job:{...job,state:'ready',outputs:[{},{}]}}});assert.equal(r.calls.length,1);assert.match(r.sent.at(-1).text,/پوستر آماده/);});

test('new design menu allows only one output and is read-free',async()=>{const r=await run('igp:design:'+id);assert.equal(r.calls.length,0);assert.deepEqual(r.sent[0].reply_markup.inline_keyboard.flat().filter(b=>b.callback_data.startsWith('igp:quote:')).map(b=>b.callback_data),['igp:quote:'+id+':1']);assert.doesNotMatch(r.sent[0].text,/پوستر اسلایدی/);});
