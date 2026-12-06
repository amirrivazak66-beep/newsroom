import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifySourceVisual,preflightEditorialPoster} from '../supabase/functions/radin-instagram-production/editorial-preflight.mjs';
import {buildReproductionPoster,posterCopyFromReceipt} from '../supabase/functions/radin-instagram-production/core.mjs';
const original={source_index:1,headline:'آینده را بپذیریم و آماده باشیم',headline_top:'آینده را بپذیریم',headline_bottom:'و آماده باشیم',kicker:'پذیرش آینده',body:'روابط در زندگی همیشه به شکل یکسان ادامه پیدا نمی‌کنند.',summary:'در طول زندگی، شکل روابط و آدم‌های اطراف ما تغییر می‌کنند.',highlight:'سن افراد در زندگی شما',highlight_label:'سن مناسب برای حفظ روابط',source_label:'نام یک سازنده',photo_top:.15,photo_bottom:.9,photo_left:.1,photo_right:1,photo_usable:true,graphic:{kind:'none',title:'',unit:'',rows:[]}};
const chart={index:1,unreadable:false,visual_kind:'photo',text:'همه افراد برای همیشه کنار ما نمی‌مانند\nسن شما ۸۰ ۷۰ ۶۰ ۵۰ ۴۰ ۳۰ ۲۰ ۱۰\nافراد در زندگی شما\nدوست کودکی (حدود سن ۱۵)، مادر (حدود سن ۵۰)، برادر (حدود سن ۷۰)، همسر (حدود سن ۴۸)، بهترین دوست (حدود سن ۵۰)، همکار (حدود سن ۴۵)\nکدام روابط ارزش حفظ کردن دارند؟'};
test('known failure: axes and graphic evidence override a mistaken photo label; redraw unnumbered roles',()=>{
 assert.equal(classifySourceVisual(chart),'chart');
 const guarded=preflightEditorialPoster(original,[chart]);
 assert.equal(guarded.photo_usable,false);
 assert.equal(guarded.kicker,'روابط انسانی');
 assert.equal(guarded.headline,'همه افراد برای همیشه کنار ما نمی‌مانند');
 assert.equal(guarded.highlight,'');assert.equal(guarded.highlight_label,'');assert.equal(guarded.source_label,'');
 assert.equal(guarded.graphic.kind,'graphic');assert.equal(guarded.graphic.narrative,'map');assert.equal(guarded.graphic.rows.length,6);
 assert.ok(guarded.graphic.rows.every(r=>r.value===''&&r.source_index===1));
 const value={slides:[chart],posters:[original],caption:'این نمودار یادآور تغییر رابطه‌ها در طول زندگی است.\nنویسنده: نام یک سازنده\n@source_account'};
 const parsed=posterCopyFromReceipt({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]},{output_count:1,input_snapshot:{media:[{}],caption:value.caption}});
 const svg=buildReproductionPoster({poster:parsed.posters[0],imageData:'invalid-original-raster',index:1,count:1});
 assert.ok(svg.includes('data-topic="society"'));assert.ok(svg.includes('editorial-network'));assert.doesNotMatch(parsed.caption,/نویسنده|@source_account/);assert.ok(svg.includes('دوست کودکی'));assert.ok(svg.includes('روابط انسانی'));
 assert.doesNotMatch(svg,/invalid-original-raster|سن مناسب|نام یک سازنده|پذیرش آینده|textLength/);
});
test('new unknown and designed sources fail closed; a positively classified clean photo may remain a photo',()=>{
 const s={index:1,text:'تصویری از کشاورزی و آماده‌سازی زمین برای کاشت.',unreadable:false,visual_kind:'unknown'};
 assert.equal(preflightEditorialPoster(original,[s]).photo_usable,false);
 assert.equal(preflightEditorialPoster(original,[{...s,visual_kind:'designed'}]).photo_usable,false);
 assert.equal(preflightEditorialPoster(original,[{...s,visual_kind:'photo'}]).photo_usable,true);
});
test('delivery gate blocks a pasted graphic and retries rendering only as a clean one-output brief',async()=>{
 const {assertEditorialOutput,renderCheckedOutput}=await import('../supabase/functions/radin-instagram-production/output-gate.mjs');
 const corrected={...preflightEditorialPoster(original,[chart]),chart_needs_calibration:false};
 const make=p=>buildReproductionPoster({poster:p,imageData:'',index:1,count:1});
 const good=make(corrected);assert.equal(assertEditorialOutput(good,corrected),good);
 const bad=good.replace('</svg>','<image href="pasted-chart" /></svg>');
 assert.throws(()=>assertEditorialOutput(bad,corrected),/poster_quality_blocked/);
 let builds=0;
 const rebuilt=renderCheckedOutput({poster:corrected,count:1,make:p=>{builds++;return builds===1?bad:make(p);}});
 assert.equal(builds,2);assert.match(rebuilt,/data-layout="brief"/);assert.doesNotMatch(rebuilt,/pasted-chart/);
 assert.throws(()=>renderCheckedOutput({poster:corrected,count:1,make:()=>bad}),/poster_quality_blocked/);
});

test('meaningful age axes block a role-only replacement, even if the SVG itself is brand-compliant',async()=>{const {renderCheckedOutput}=await import('../supabase/functions/radin-instagram-production/output-gate.mjs');const p=preflightEditorialPoster(original,[chart]);assert.equal(p.chart_needs_calibration,true);assert.throws(()=>renderCheckedOutput({poster:p,count:1,make:()=>assert.fail('never generate incomplete replacement')}),/poster_chart_needs_calibration/);});
