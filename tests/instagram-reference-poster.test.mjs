import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildReproductionPoster,validatePosterCopy,POSTER_COPY_SCHEMA} from '../supabase/functions/radin-instagram-production/core.mjs';
import {referencePosterDisplay,POSTER_RENDER_VERSION} from '../supabase/functions/radin-instagram-production/reference-poster.mjs';
const poster={source_index:1,headline:'منطقه ۶؛ صدرنشین رشد قیمت مسکن تهران',headline_top:'منطقه ۶؛ صدرنشین',headline_bottom:'رشد قیمت مسکن تهران',kicker:'بازار مسکن تهران',body:'منطقه ۶ با رشد ۱۵۳ درصدی قیمت مسکن طی ۱۲ ماه، در میان ۲۲ منطقهٔ پایتخت بیشترین افزایش را ثبت کرد. مدیریت شهری برای تسهیل نوسازی تلاش می‌کند.',highlight:'۱۵۳ درصد افزایش قیمت',highlight_label:'رشد قیمت مسکن\nدر دورهٔ ۱۲ماهه',summary:'بیشترین افزایش در میان ۲۲ منطقهٔ پایتخت',source_label:'منبع: گزارش مجمع فعالان اقتصادی',image_note:'تصویر تزئینی از تهران',photo_top:.035,photo_bottom:.64,photo_left:.18,photo_right:1};
const png=Buffer.alloc(24);png[0]=137;png[1]=80;png.writeUInt32BE(1440,16);png.writeUInt32BE(1798,20);const data='data:image/png;base64,'+png.toString('base64');
test('approved reference uses full-bleed fading photo, gold topic pill, large two-tone title and a prominent numeric metric',()=>{
 const d=referencePosterDisplay(poster);assert.equal(d.metric,'۱۵۳٪');assert.deepEqual(d.headline,[poster.headline_top,poster.headline_bottom]);
 const svg=buildReproductionPoster({poster,imageData:data,index:1,count:1});
 assert.match(svg,/<svg x="0" y="0" width="1080" height="600"/);assert.match(svg,/id="fade"/);assert.match(svg,/id="gold-text"/);assert.match(svg,/rx="35"/);assert.match(svg,/L502 939 552 1040/);assert.match(svg,/>۱۵۳٪<\/text>/);assert.match(svg,/textLength="400"/);assert.match(svg,/textLength="950"/);assert.match(svg,/font-weight="900"/);
 for(const text of [poster.kicker,poster.headline_top,poster.headline_bottom,poster.summary,poster.source_label,'@RadinNews','khabarradin.ir'])assert.ok(svg.includes(text),text);
 assert.ok(!svg.includes('مدیریت شهری برای'));assert.ok(!svg.includes('1 / 1'));assert.equal(POSTER_RENDER_VERSION,'reference-gold-v3');
 for(const tag of svg.match(/<text\b[^>]*>/g))assert.ok((tag.match(/\bdirection=/g)||[]).length<=1);
 const album=buildReproductionPoster({poster,imageData:data,index:2,count:3});assert.match(album,/2 \/ 3/);
});
test('display copy cannot smuggle new numbers or invalid crop coordinates; future AI schema includes bounded display fields',()=>{
 const copy={slides:[{index:1,text:poster.body,unreadable:false}],posters:[poster],caption:poster.body};const job={output_count:1,input_snapshot:{media:[{}],caption:poster.body}};
 assert.equal(validatePosterCopy(copy,job),copy);assert.throws(()=>validatePosterCopy({...copy,posters:[{...poster,summary:'رشد ۹۹۹ درصدی قیمت مسکن'}]},job),/number_not_in_source/);assert.throws(()=>validatePosterCopy({...copy,posters:[{...poster,photo_left:.9}]},job),/source_invalid/);
 for(const field of ['kicker','headline_top','headline_bottom','summary','source_label','image_note']){assert.ok(POSTER_COPY_SCHEMA.schema.properties.posters.items.required.includes(field));assert.ok(POSTER_COPY_SCHEMA.schema.properties.posters.items.properties[field].maxLength>0);}
 const unknown=referencePosterDisplay({...poster,source_label:'',headline_top:'تیتر متفاوت',headline_bottom:'ادعای تازه'});assert.equal(unknown.source,'');assert.equal(unknown.headline,null);
});
