import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeNumberedList,prepareNativePoster,buildNativePosterSvg,normalizeNativeCaption,nativeOutputsCanApply,NATIVE_POSTER_VERSION,RADIN_REPRODUCTION_SIGNATURE} from '../supabase/functions/radin-instagram-production/native-reproduction.mjs';
const a='۱. مورد اول\n۲. مورد دوم\n۳. مورد سوم';
const b='۱. مورد چهارم\n۲. مورد پنجم\n۳. مورد ششم';
const job=(slides,caption='')=>({input_snapshot:{media:slides.map(()=>({type:'photo'})),source_caption:caption},copy:{slides:slides.map(text=>({text,unreadable:false}))}});
const poster={headline:'موضوع اینفوگرافیک',summary:'این بند خلاصهٔ متن آزمایشی است.',kicker:'مدیریت مالی',photo_usable:true,source_label:'DISIPLINE.IR'};
test('single slide flagged as photo is drawn from text, not original PNG or promotional label',()=>{
  const svg=buildNativePosterSvg(prepareNativePoster(job([a],a),poster),'data:image/png;base64,AAAA');
  assert.match(svg,/مورد دوم/u);
  assert.match(svg,new RegExp(RADIN_REPRODUCTION_SIGNATURE,'u'));
  assert.equal((svg.match(/<image\b/g)??[]).length,1);
  assert.ok(!svg.includes('DISIPLINE'));
  assert.equal((svg.match(/موضوع اینفوگرافیک/g)??[]).length,1);
});
test('album uses the same native output, pooling checked lists from multiple slides',()=>{
  const p=prepareNativePoster(job([a,b]),poster);
  assert.equal(p.rows.length,6);
  assert.equal(p.rows.at(-1).label,'مورد ششم');
});
test('numbered extraction rejects skipped and duplicate rows',()=>{
  assert.equal(nativeNumberedList('۱. مورد اول\n۳. مورد سوم\n۴. مورد چهارم').length,0);
  assert.equal(nativeNumberedList('۱. مورد اول\n۲. مورد اول\n۳. مورد سوم').length,0);
});
test('unreadability, dense text with no verified data, and partial album lists are not approved',()=>{
  const problem=job(['جدول\nبخش یک\nبخش دو\nبخش سه']);
  assert.throws(()=>prepareNativePoster(problem,poster),/requires_rebuild/);
  assert.throws(()=>prepareNativePoster(job([a,'محتوای خوانا ولی بدون لیست']),poster),/requires_rebuild/);
  problem.copy.slides[0].unreadable=true;
  assert.throws(()=>prepareNativePoster(problem,poster),/unreadable/);
});
test('caption is signed idempotently and legacy previews cannot reach apply',()=>{
  const cap=normalizeNativeCaption('کپشن تست');
  assert.equal(normalizeNativeCaption(cap),cap);
  const x={state:'ready',output_count:1,outputs:[{type:'photo',render_version:'reference-gold-v6'}]};
  assert.equal(nativeOutputsCanApply(x),false);
  x.outputs[0].render_version=NATIVE_POSTER_VERSION;
  assert.equal(nativeOutputsCanApply(x),true);
  x.outputs[0].type='document';
  assert.equal(nativeOutputsCanApply(x),false);
});
