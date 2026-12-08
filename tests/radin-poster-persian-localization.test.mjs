import test from 'node:test';
import assert from 'node:assert/strict';
import { localizePosterOutput,sourceNeedsPersian } from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
import { nativeNumberedList,prepareNativePoster,buildNativePosterSvg } from '../supabase/functions/radin-instagram-production/native-reproduction.mjs';
const poster={source_index:1,headline:'آمادگی تیم برای مسابقه',body:'برنامهٔ تمرین و زمان‌بندی مسابقه اعلام شد.',kicker:'ورزش',summary:'زمان و مراحل آمادگی تیم'};
const caption='مرور مراحل و زمان‌بندی آماده‌سازی تیم.';
const raw='1. Walk 2km\n2. Stretch for 10 minutes\n3. Rest for 2 hours';
const localized=['پیاده‌روی ۲ کیلومتر','حرکات کششی به‌مدت ۱۰ دقیقه','استراحت به‌مدت ۲ ساعت'];
const j={input_snapshot:{media:[{}],source_caption:raw}};
const input=()=>({slides:[{index:1,text:raw,unreadable:false,source_language:'other',text_fa:localized.map((t,i)=>`${i+1}. ${t}`).join('\n')}],posters:[{...poster}],caption,source_caption_language:'other',source_caption_rows_fa:localized});
test('foreign captions and embedded list text render as Persian from one receipt, keeping source',()=>{
 const copy=localizePosterOutput(input(),j,nativeNumberedList);
 assert.equal(copy.slides[0].text,raw);
 const plan=prepareNativePoster({...j,copy},copy.posters[0]);
 assert.deepEqual(plan.rows.map(r=>r.label),localized);
 const svg=buildNativePosterSvg(plan,'data:image/png;base64,AAAA');
 assert.match(svg,/۱۰ دقیقه/u);
 assert.doesNotMatch(svg,/Stretch|Walk/u);
});
test('blocks number changes, unit substitution, incompletely translated lines, and leaked foreign output',()=>{
 let v=input();v.source_caption_rows_fa=[...localized];v.source_caption_rows_fa[0]='پیاده‌روی ۳ کیلومتر';
 assert.throws(()=>localizePosterOutput(v,j,nativeNumberedList),/numbers_changed/);
 v=input();v.source_caption_rows_fa=[...localized];v.source_caption_rows_fa[0]='پیاده‌روی ۲ مایل';
 assert.throws(()=>localizePosterOutput(v,j,nativeNumberedList),/unit_changed/);
 v=input();v.slides[0].text_fa='مورد نخست';
 assert.throws(()=>localizePosterOutput(v,j,nativeNumberedList),/slide_alignment/);
 v=input();v.posters[0].headline='A new team schedule';
 assert.throws(()=>localizePosterOutput(v,j,nativeNumberedList),/needs_review/);
 assert.throws(()=>prepareNativePoster({...j,copy:input()},poster),/needs_review/);
});
test('Arabic slide flagged as non-Persian translates without changing the amount',()=>{
 const a={input_snapshot:{media:[{}],source_caption:''}};
 const v={slides:[{index:1,text:'ارتفع السعر ٥٪',source_language:'other',text_fa:'قیمت ۵ درصد افزایش یافت',unreadable:false}],posters:[poster],caption};
 assert.deepEqual(localizePosterOutput(v,a,nativeNumberedList).persian_localization.slideText,[v.slides[0].text_fa]);
 v.slides[0].text_fa=v.slides[0].text;
 assert.throws(()=>localizePosterOutput(v,a,nativeNumberedList),/needs_review/);
 assert.equal(sourceNeedsPersian('Новая программа'),true);
 assert.equal(sourceNeedsPersian('گزارش تازه OpenAI منتشر شد.'),false);
});
test('tables keep row pairing, units and exact numbers through the translated view',()=>{
 const a={input_snapshot:{media:[{}],source_caption:''}};
 const graphic={kind:'table',title:'Membership',unit:'Percent',rows:[{label:'Women',value:'60%'},{label:'Men',value:'40%'}]};
 const graphic_fa={kind:'table',title:'عضویت',unit:'درصد',rows:[{label:'زنان',value:'۶۰٪'},{label:'مردان',value:'۴۰٪'}]};
 const v={slides:[{index:1,text:'Membership\nWomen 60%\nMen 40%',source_language:'other',text_fa:'عضویت\nزنان ۶۰٪\nمردان ۴۰٪',unreadable:false}],posters:[{...poster,graphic,graphic_fa}],caption};
 const copy=localizePosterOutput(v,a,nativeNumberedList);
 const plan=prepareNativePoster({...a,copy},copy.posters[0]);
 assert.deepEqual(plan.rows,graphic_fa.rows);
 assert.equal(plan.unit,'درصد');
 v.posters[0].graphic_fa={...graphic_fa,rows:[...graphic_fa.rows].reverse()};
 assert.throws(()=>localizePosterOutput(v,a,nativeNumberedList),/numbers_changed/);
});
test('old Persian copies require no translation payload and are unchanged',()=>{
 const v={slides:[{text:'۱. مرور تیم\n۲. برنامهٔ ورزش\n۳. زمان مسابقه',unreadable:false}],posters:[poster],caption};
 const a={input_snapshot:{media:[{}],source_caption:v.slides[0].text}};
 const copy=localizePosterOutput(v,a,nativeNumberedList);
 assert.deepEqual(prepareNativePoster({...a,copy},copy.posters[0]).rows,nativeNumberedList(a.input_snapshot.source_caption));
});

test('permits a translated numeric range but not flipping the sign of a value',()=>{
 const a={input_snapshot:{media:[{}],source_caption:''}};
 const v={slides:[{index:1,text:'Range 10-20 km\nChange +5%',source_language:'other',text_fa:'بازهٔ ۱۰ تا ۲۰ کیلومتر\nتغییر +۵٪',unreadable:false}],posters:[poster],caption};
 assert.ok(localizePosterOutput(v,a,nativeNumberedList).persian_localization.slideText.length);
 v.slides[0].text_fa='بازهٔ ۱۰ تا ۲۰ کیلومتر\nتغییر -۵٪';
 assert.throws(()=>localizePosterOutput(v,a,nativeNumberedList),/numbers_changed/);
});

test('weather-map regression: a creator handle and reordered calendar wording are not translation failures',()=>{
 const raw='@map_creator\nNight between Dec 1st and Dec 2nd 2026\nIn the capital cities in Celsius\n-7°\n-12°\n-18°\nThe lowest Celsius temperature between December 1st at 18:00 and December 2nd at 06:00, 2026.';
 const fa='@map_creator\nبین شب اول دسامبر و دوم دسامبر ۲۰۲۶\nدر پایتخت‌ها به درجه سانتی‌گراد\n-۷°\n-۱۲°\n-۱۸°\nکمترین دما به درجه سانتی‌گراد، بین ساعت ۱۸:۰۰ اول دسامبر و ۰۶:۰۰ دوم دسامبر ۲۰۲۶.';
 const p={...poster,graphic:{kind:'none',title:'',unit:'',rows:[]}};
 const a={input_snapshot:{media:[{}],source_caption:'#weather #Europe'}};
 const train={slides:[{index:1,text:raw,source_language:'other',text_fa:fa,unreadable:false}],posters:[p],caption};
 const copy=localizePosterOutput(train,a,nativeNumberedList);
 assert.equal(copy.slides[0].text,raw);
 assert.ok(!copy.persian_localization.slideText[0].includes('@map_creator'));
 assert.throws(()=>prepareNativePoster({...a,copy},p),/poster_map_values_need_labels/);
 train.slides[0].text_fa=fa.replace('۱۸:۰۰ اول','۰۶:۰۰ اول').replace('۰۶:۰۰ دوم','۱۸:۰۰ دوم');
 assert.throws(()=>localizePosterOutput(train,a,nativeNumberedList),/datetime_changed/);
});

test('signed temperature text is left-to-right even in a Persian poster',()=>{
 const svg=buildNativePosterSvg({headline:'دمای کمینهٔ دو پایتخت',kicker:'هواشناسی',rows:[{label:'نقطهٔ اول',value:'−۱۸°'},{label:'نقطهٔ دوم',value:'۱۳°'}],unit:'درجه سانتی‌گراد'},'data:image/png;base64,AAAA');
 assert.match(svg,/direction="ltr"[^>]*>−۱۸°<\/text>/u);
});
