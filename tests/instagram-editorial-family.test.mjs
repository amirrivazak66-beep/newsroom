import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveVisualFamily} from '../supabase/functions/radin-instagram-production/visual-family.mjs';
import {buildReproductionPoster,posterCopyFromReceipt} from '../supabase/functions/radin-instagram-production/core.mjs';
const p={source_index:1,headline:'یک جمع‌بندی از محتوای ورودی',body:'این متن جمع‌بندی کوتاهی از ورودی‌های این پرونده است.',highlight:'',highlight_label:'',photo_top:0,photo_bottom:1,photo_left:0,photo_right:1,photo_usable:false};
const row=(source_index,label,value,evidence)=>({source_index,label,value,evidence});
const cases=[
 {narrative:'guide',topic:'career',rows:[row(2,'ورود اطلاعات','ریسک بیشتر','ورود اطلاعات — ریسک بیشتر'),row(9,'گرافیک قالبی','طراحی هویت بصری','گرافیک قالبی ← طراحی هویت بصری')],route:'steps'},
 {narrative:'comparison',topic:'economy',unit:'میلیون تومان',rows:[row(1,'تهران','۳۰۰','تهران ۳۰۰ میلیون تومان'),row(1,'شیراز','۱۷۷','شیراز ۱۷۷ میلیون تومان')],route:'bars'},
 {narrative:'trend',topic:'economy',unit:'درصد',rows:[row(1,'۱۴۰۱','۳','۱۴۰۱: ۳ درصد'),row(2,'۱۴۰۲','۴','۱۴۰۲: ۴ درصد')],route:'ordered-periods'},
 {narrative:'notice',topic:'logistics',rows:[row(1,'زمان دریافت','شنبه','زمان دریافت: شنبه')],route:'notice'},
 {narrative:'digest',topic:'health',rows:[row(1,'پرستاری','مراقبت مستقیم','پرستاری: مراقبت مستقیم')],route:'digest'},
];
function receipt(graphic,sourceRows=graphic.rows,inputCount=Math.max(...sourceRows.map(r=>r.source_index))){
 const input_snapshot={media:Array.from({length:inputCount},()=>({})),caption:p.body};
 const copy={posters:[{...p,graphic}],slides:input_snapshot.media.map((_,i)=>({index:i+1,text:sourceRows.filter(r=>r.source_index===i+1).map(r=>r.evidence).join('\n')||'مکمل همان گزارش',unreadable:false})),caption:p.body};
 const provider={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(copy)}]}]};
 return posterCopyFromReceipt(provider,{output_count:1,input_snapshot});
}
test('1–10 input slides yield one validated graphic; cross-slide evidence drives different families',()=>{
 for(const c of cases){
  const g={kind:c.unit?'table':'graphic',title:'چکیدهٔ موضوع',unit:'',...c};
  const copy=receipt(g,g.rows,c.narrative==='guide'?10:undefined);
  assert.equal(copy.posters.length,1);assert.equal(copy.posters[0].graphic.rows.length,c.rows.length);
  assert.equal(resolveVisualFamily(copy.posters[0].graphic).route,c.route);
  const svg=buildReproductionPoster({poster:copy.posters[0],imageData:'',index:1,count:1});
  assert.ok(svg.includes('data-layer="editorial-'+c.route+'"'));assert.ok(!/textLength|lengthAdjust/.test(svg));
 }
});
test('a different topic has a different object, and values, fabricated evidence and wrong units fail closed',()=>{
 const g={kind:'table',title:'قیمت',unit:'میلیون تومان',narrative:'comparison',topic:'economy',rows:cases[1].rows};
 assert.notEqual(resolveVisualFamily(g).icon,resolveVisualFamily({...g,topic:'culture'}).icon);
 const bad={...g,rows:[{...g.rows[0],value:'۱۷۷'},g.rows[1]]};
 assert.deepEqual(receipt(bad,g.rows).posters[0].graphic.rows,[g.rows[1]]);
 const mismatch={...g,unit:'دلار',rows:g.rows};
 assert.equal(receipt(mismatch,g.rows).posters[0].graphic.kind,'none');
 const fake={...g,rows:[{...g.rows[0],source_index:2},g.rows[1]]};
 assert.equal(receipt(fake,g.rows,2).posters[0].graphic.rows.length,1);
});
test('subject chooses a full-page palette independently from narrative and new categories have distinct motifs',()=>{
 const g={kind:'graphic',title:'اطلاعیهٔ جلسه',unit:'',narrative:'notice',rows:[row(1,'زمان دریافت','شنبه','زمان دریافت: شنبه')]};
 const p1=receipt({...g,topic:'politics'}).posters[0],p2=receipt({...g,topic:'society'}).posters[0],p3=receipt({...g,topic:'sports'}).posters[0];
 const renders=[p1,p2,p3].map(poster=>buildReproductionPoster({poster,imageData:'',index:1,count:1}));
 assert.ok(renders.every(svg=>svg.includes('data-layout="headline-first"')&&svg.includes('id="topic-bg"')));
 assert.match(renders[0],/data-topic="politics".*#382b36/);assert.match(renders[1],/data-topic="society".*#16424b/);assert.match(renders[2],/data-topic="sports".*#25264b/);
 const score={kind:'table',title:'نتیجهٔ مسابقه',unit:'',topic:'sports',narrative:'score',rows:[row(1,'بهار','۲','بهار ۲'),row(1,'رود','۱','رود ۱')]};
 assert.equal(resolveVisualFamily(score).route,'scoreboard');
 const sp=receipt(score).posters[0];
 assert.match(buildReproductionPoster({poster:sp,imageData:'',index:1,count:1}),/data-layout="headline-score".*data-layer="editorial-scoreboard"/);
 const econ={kind:'table',title:'قیمت',unit:'میلیون تومان',topic:'economy',narrative:'comparison',rows:cases[1].rows};
 assert.match(buildReproductionPoster({poster:receipt(econ).posters[0],imageData:'',index:1,count:1}),/data-layout="data-first".*data-layer="editorial-bars"/);
});
