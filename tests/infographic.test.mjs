import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateInfographicPlan,sourceInfographicPlan,infographicSource,extractInfographicPlan,infographicPrompt,generateInfographic} from '../supabase/functions/radin-infographic-export/infographic.mjs';
const points=['در نشست امروز افزایش همکاری اقتصادی بررسی شد.','به گفته سخنگوی وزارت، تصمیم نهایی هنوز گرفته نشده است.'];const source=points.join(' ');
test('facts must be literal source excerpts, without new claims, duplicates or fabricated figures',()=>{
 assert.deepEqual(validateInfographicPlan({points},source),{points});
 for(const plan of [{points:[points[0]]},{points:[points[0],points[0]]},{points:[points[0],'میزان رشد به ۵۰ درصد رسید.']},{points:['کوتاه',points[1]]}])assert.equal(validateInfographicPlan(plan,source),null);
});
test('Gemini plan is accepted only after source evidence validation; errors do not invent fallback facts',async()=>{
 const logged=[];let calls=0;const plan=await extractInfographicPlan({source,apiKey:'mock',record:async r=>logged.push(r),request:async()=>{calls++;return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({points})}]}}]}));}});
 assert.deepEqual(plan,{points});assert.equal(calls,1);assert.equal(logged[0].task,'infographic_extract');
 await assert.rejects(extractInfographicPlan({source:'کوتاه',apiKey:'mock'}),/کافی نیست/);
 const fallback=await extractInfographicPlan({source,apiKey:'mock',request:async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"points":[]}'}]}}]}))});assert.deepEqual(fallback,{points});
});
test('free composition has no fixed Radin branding and explicitly forbids fabricated charts',()=>{
 const prompt=infographicPrompt({title:'همکاری اقتصادی',plan:{points}});assert.match(prompt,/NO fixed template/);assert.match(prompt,/no invented axes/);assert.match(prompt,/preserving attribution/);assert.doesNotMatch(prompt,/@RadinNews|#0047BB/);
 const branded=infographicPrompt({title:'خبر',plan:{points},brand:{primary_color:'#007F68',channel_tag:'@ExampleChannel'}});assert.match(branded,/#007F68/);assert.match(branded,/@ExampleChannel/);
});
test('text-only forward can generate infographic without any photo; customer logo uses edit reference',async()=>{
 for(const brand of [null,{logoData:'data:image/png;base64,YWJj',primary_color:'#00AA88',channel_tag:'@ExampleChannel'}]){
 let target,body;const raw=await generateInfographic({title:'خبر',plan:{points},brand,apiKey:'mock',request:async(url,options)=>{target=url;body=JSON.parse(options.body);return new Response(JSON.stringify({data:[{b64_json:'a'.repeat(1400)}]}));}});
 assert.equal(raw.length,1400);assert.equal(body.size,'1024x1536');assert.equal(body.output_format,'jpeg');assert.ok(target.endsWith(brand?'/edits':'/generations'));if(brand)assert.equal(body.images[0].image_url,brand.logoData);else assert.equal(body.images,undefined);
 }
});
test('provider failure is explicit and never returns a pretend infographic',async()=>{
 await assert.rejects(generateInfographic({title:'خبر',plan:{points},apiKey:'mock',request:async()=>new Response('{}',{status:429})}),/اعتبار یا سهمیه/);
});

test('short forwarded earthquake report survives empty model response and network timeout without inventing facts',async()=>{
 const report='🇺🇸🔴زلزله ۵ ریشتری سواحل جنوبی کالیفرنیا را لرزاند\n💢رسانه‌های آمریکایی گزارش دادند، دقایقی پیش حدود ساعت ۹:۳۰ صبح به وقت محلی، زمین‌لرزه‌ای به بزرگی ۵ ریشتر در شهرستان لس‌آنجلس (نزدیک منهتن بیچ) رخ داد.\n✅ @AkhbarTelFori';
 for(const request of [async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"points":[]}'}]}}]})),async()=>{throw new Error('timeout')}]){
  const plan=await extractInfographicPlan({source:report,apiKey:'mock',request});assert.equal(plan.points.length,2);assert.ok(plan.points.every(p=>infographicSource(report).includes(p)));assert.ok(plan.points.some(p=>p.includes('رسانه های آمریکایی گزارش دادند')));
 }
 assert.equal(sourceInfographicPlan('خبر ناکافی و خیلی کوتاه'),null);
});
test('Arabic/Persian typography and numeric glyph differences do not change factual evidence',()=>{
 const source='به گفته سخنگوي وزارت، زمين لرزه 5 ريشتر بوده است. مسئولان اعلام کردند که بررسی ها ادامه دارد.';
 const plan={points:['به گفته سخنگوی وزارت، زمین‌لرزه ۵ ریشتر بوده است.','مسئولان اعلام کردند که بررسی ها ادامه دارد.']};assert.ok(validateInfographicPlan(plan,source));
});
