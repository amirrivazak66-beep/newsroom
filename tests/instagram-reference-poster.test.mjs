import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildReproductionPoster,validatePosterCopy,POSTER_COPY_SCHEMA} from '../supabase/functions/radin-instagram-production/core.mjs';
import {referencePosterDisplay,POSTER_RENDER_VERSION} from '../supabase/functions/radin-instagram-production/reference-poster.mjs';
const poster={source_index:1,headline:'منطقه ۶؛ صدرنشین رشد قیمت مسکن تهران',headline_top:'منطقه ۶؛ صدرنشین',headline_bottom:'رشد قیمت مسکن تهران',kicker:'بازار مسکن تهران',body:'منطقه ۶ با رشد ۱۵۳ درصدی قیمت مسکن طی ۱۲ ماه، در میان ۲۲ منطقهٔ پایتخت بیشترین افزایش را ثبت کرد. مدیریت شهری برای تسهیل نوسازی تلاش می‌کند.',highlight:'۱۵۳ درصد افزایش قیمت',highlight_label:'رشد قیمت مسکن\nدر دورهٔ ۱۲ماهه',summary:'بیشترین افزایش در میان ۲۲ منطقهٔ پایتخت',source_label:'منبع: گزارش مجمع فعالان اقتصادی',image_note:'تصویر تزئینی از تهران',photo_top:.035,photo_bottom:.64,photo_left:.18,photo_right:1};
const png=Buffer.alloc(24);png[0]=137;png[1]=80;png.writeUInt32BE(1440,16);png.writeUInt32BE(1798,20);const data='data:image/png;base64,'+png.toString('base64');
test('approved reference uses integrated logo and non-overlapping photo, gold topic pill, large two-tone title and a prominent numeric metric',()=>{
 const d=referencePosterDisplay(poster);assert.equal(d.metric,'۱۵۳٪');assert.deepEqual(d.headline,[poster.headline_top,poster.headline_bottom]);
 const svg=buildReproductionPoster({poster,imageData:data,index:1,count:1});
 assert.match(svg,/<svg x="30" y="45" width="751" height="398"/);assert.match(svg,/id="fade"/);assert.match(svg,/id="gold-text"/);assert.match(svg,/rx="35"/);assert.match(svg,/L502 939 552 1040/);assert.match(svg,/>۱۵۳٪<\/text>/);assert.doesNotMatch(svg,/textLength|lengthAdjust/);assert.match(svg,/<image x="839" y="61" width="190" height="153"[^>]+data:image\/png;base64,/);assert.match(svg,/font-weight="900"/);
 for(const text of [poster.kicker,poster.headline_top,poster.headline_bottom,poster.summary,poster.source_label,'@RadinNews','khabarradin.ir'])assert.ok(svg.includes(text),text);
 assert.ok(!svg.includes('مدیریت شهری برای'));assert.ok(!svg.includes('1 / 1'));assert.equal(POSTER_RENDER_VERSION,'reference-gold-v6');
 for(const tag of svg.match(/<text\b[^>]*>/g))assert.ok((tag.match(/\bdirection=/g)||[]).length<=1);
 const album=buildReproductionPoster({poster,imageData:data,index:2,count:3});assert.match(album,/2 \/ 3/);
});
test('display copy cannot smuggle new numbers or invalid crop coordinates; future AI schema includes bounded display fields',()=>{
 const copy={slides:[{index:1,text:poster.body,unreadable:false}],posters:[poster],caption:poster.body};const job={output_count:1,input_snapshot:{media:[{}],caption:poster.body}};
 assert.equal(validatePosterCopy(copy,job),copy);assert.throws(()=>validatePosterCopy({...copy,posters:[{...poster,summary:'رشد ۹۹۹ درصدی قیمت مسکن'}]},job),/number_not_in_source/);assert.throws(()=>validatePosterCopy({...copy,posters:[{...poster,photo_left:.9}]},job),/source_invalid/);
 for(const field of ['kicker','headline_top','headline_bottom','summary','source_label','image_note']){assert.ok(POSTER_COPY_SCHEMA.schema.properties.posters.items.required.includes(field));assert.ok(POSTER_COPY_SCHEMA.schema.properties.posters.items.properties[field].maxLength>0);}
 const unknown=referencePosterDisplay({...poster,source_label:'',headline_top:'تیتر متفاوت',headline_bottom:'ادعای تازه'});assert.equal(unknown.source,'');assert.equal(unknown.headline,null);
});

test('text-heavy source image is not rendered when no clean crop is available',()=>{
 const svg=buildReproductionPoster({poster:{...poster,photo_usable:false,highlight:''},imageData:'',index:1,count:1});
 assert.doesNotMatch(svg,/<svg x="30" y="45"/);
 assert.doesNotMatch(svg,/L502 939 552 1040/);
 assert.match(svg,/data:image\/png;base64,/);
});
test('one-to-ten cached slides can feed one poster; a missing slide fails closed',()=>{
 for(const count of [1,10]){
  const slides=Array.from({length:count},(_,i)=>({index:i+1,text:poster.body,unreadable:false}));
  const job={output_count:1,input_snapshot:{media:slides.map(()=>({type:'photo'})),caption:poster.body,source_caption:'متن کپشن اصلی'}};
  const copy={slides,posters:[{...poster,source_index:count,photo_usable:true}],caption:'خلاصهٔ فارسی از اسلایدها و کپشن اصلی، بدون تغییر اعداد.'};
  assert.equal(validatePosterCopy(copy,job),copy);
  assert.throws(()=>validatePosterCopy({...copy,slides:slides.slice(1)},job),/poster_copy_invalid/);
 }
 assert.equal(POSTER_COPY_SCHEMA.schema.properties.caption.maxLength,780);
});
test('partially rendered v3 albums retain their existing typography and layout',()=>{
 const legacy=buildReproductionPoster({poster,imageData:data,index:2,count:3,legacy:true});
 assert.match(legacy,/textLength="950"/);
 assert.doesNotMatch(legacy,/<image x="860" y="38"/);
 assert.match(legacy,/2 \/ 3/);
});

test('integrated logo sits beside the visual; v4/v5 continuations retain prior geometry',()=>{
 const args={poster,imageData:data,index:2,count:3};
 const svg=buildReproductionPoster(args);
 const [,logoX]=svg.match(/<image x="(\d+)" y="61" width="190"/);
 const [,photoX,photoW]=svg.match(/<svg x="(\d+)" y="45" width="(\d+)"/);
 assert.ok(Number(photoX)+Number(photoW)<Number(logoX));
 assert.doesNotMatch(svg,/M32 136H1048/);
 assert.match(svg,/<svg x="30"[^>]+preserveAspectRatio="xMidYMid meet"/);
 const previous=buildReproductionPoster({...args,previousLayout:true});
 assert.match(previous,/<svg x="0" y="0" width="1080" height="600"/);
 assert.match(previous,/<image x="860" y="38" width="172" height="156"/);
 const header=buildReproductionPoster({...args,headerLayout:true});
 assert.match(header,/<svg x="30" y="148" width="1020" height="310"/);
 assert.match(header,/<image x="860" y="9" width="172" height="119"/);
});
test('table or designed graphic is rebuilt as vector text, never pasted; wrong row or photo is rejected',()=>{
 const job={output_count:1,input_snapshot:{media:[{}],caption:poster.body}};
 const graphic={kind:'table',title:'قیمت مسکن',unit:'میلیون تومان',rows:[{label:'تهران',value:'300'},{label:'شیراز',value:'177'}]};
 const good={...poster,photo_usable:false,graphic};
 const copy={posters:[good],slides:[{index:1,text:poster.body+'\nتهران ۳۰۰ میلیون تومان\nشیراز ۱۷۷ میلیون تومان',unreadable:false}],caption:poster.body};
 assert.equal(validatePosterCopy(copy,job),copy);
 const svg=buildReproductionPoster({poster:good,imageData:data,index:1,count:1});
 assert.match(svg,/data-layer="rebuilt-table"/);assert.match(svg,/>۳۰۰<\/text>/);assert.ok(!svg.includes(data));
 const withRows=rows=>({...copy,posters:[{...good,graphic:{...graphic,rows}}]});
 assert.throws(()=>validatePosterCopy(withRows([{label:'تهران',value:'177'}]),job),/poster_graphic_not_in_source/);
 assert.throws(()=>validatePosterCopy(withRows([{label:'تبریز',value:'300'}]),job),/poster_graphic_not_in_source/);
 assert.throws(()=>validatePosterCopy({...copy,posters:[{...good,photo_usable:true}]},job),/poster_graphic_invalid/);
 const notes={...good,graphic:{kind:'graphic',title:'گزیده نکات',unit:'',rows:[{label:'تهران',value:''}]}};
 assert.equal(validatePosterCopy({...copy,posters:[notes]},job).posters[0],notes);
 assert.match(buildReproductionPoster({poster:notes,imageData:data,index:1,count:1}),/data-layer="rebuilt-graphic"/);
 assert.ok(POSTER_COPY_SCHEMA.schema.properties.posters.items.required.includes('graphic'));
});
test('saved album recovers category lists and drops unsupported optional metrics, not invented dates in core copy',async()=>{
 const {posterCopyFromReceipt}=await import('../supabase/functions/radin-instagram-production/core.mjs');
 const slide={index:1,text:'فرصت رشد:\nهوش مصنوعی\nرباتیک و انرژی\nعلم داده',unreadable:false};
 const body='نشانه‌های رشد بر اساس مهارت و حوزه متفاوت‌اند.';
 const g={kind:'table',title:'فرصت‌ها',unit:'',rows:[{label:'فرصت رشد',value:'هوش مصنوعی، رباتیک،'},{label:'علم داده',value:'✔'}]};
 const good={...poster,headline:'مسیرهای تخصصی برای آینده',headline_top:'مسیرهای تخصصی',headline_bottom:'برای آینده',body,summary:body,source_label:'',highlight:'۳ دسته',highlight_label:'حدس مدل',photo_usable:false,graphic:g};
 const job={output_count:1,input_snapshot:{media:[{}],caption:body}};
 const receipt=(p)=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({slides:[slide],posters:[p],caption:body})}]}]});
 const fixed=posterCopyFromReceipt(receipt(good),job).posters[0];
 assert.equal(fixed.graphic.kind,'graphic');
 assert.deepEqual(fixed.graphic.rows,[{label:'فرصت رشد',value:''},{label:'علم داده',value:''}]);
 assert.equal(fixed.highlight,'');assert.equal(fixed.highlight_label,'');
 assert.throws(()=>posterCopyFromReceipt(receipt({...good,body:'پیش‌بینی تازه بازار کار برای سال ۲۰۲۷ است.'}),job),/poster_number_not_in_source/);
 const numeric={...good,graphic:{...g,rows:[{label:'فرصت رشد',value:'99'}]}};
 assert.equal(posterCopyFromReceipt(receipt(numeric),job).posters[0].graphic.kind,'none');
 assert.equal(posterCopyFromReceipt(receipt(numeric),job).posters[0].photo_usable,false);
});
