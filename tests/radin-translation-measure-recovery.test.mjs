import assert from 'node:assert/strict';
import test from 'node:test';
import {wireTranslationMeasureRecovery} from '../supabase/functions/radin-instagram-production/wire-translation-measure-recovery.mjs';

const baseline = String.raw`const digitKey=s=>String(s).replace(/[۰-۹]/gu,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
const calendarTokens=s=>({dates:[],numbers:s.match(/[+-]?\d+(?:[.٫]\d+)?/gu)?.map(n=>n.replace('٫','.'))??[]});
const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function sameMeasures(source,translation){
  const first=calendarTokens(source),second=calendarTokens(translation);
  if(!equal(first.numbers,second.numbers))throw Error("poster_translation_numbers_changed");
}
const canRecover=job=>["poster_translation_slide_alignment", "poster_translation_unit_changed"].includes(job.error_code);
return {sameMeasures,canRecover};`;
const {sameMeasures,canRecover}=new Function(wireTranslationMeasureRecovery(baseline))();
test('equivalent title and ordinal forms pass, with other values intact',()=>{
  sameMeasures('GTA VI — $2.75B','جی‌تی‌ای ۶، ۲٫۷۵ میلیارد دلار');
  sameMeasures('2013 DAY 1','۲۰۱۳ روز اول');
  sameMeasures('۸۰۰','800');
});
test('different installment, decimal, day or amount does not silently pass',()=>{
  for(const pair of [
    ['GTA V','جی‌تی‌ای ۶'],
    ['GTA VI','جی‌تی‌ای ۶٫۵'],
    ['2013 DAY 2','۲۰۱۳ روز اول'],
    ['GTA VI $2.75B','جی‌تی‌ای ۶، ۲٫۸۰ میلیارد دلار'],
  ])assert.throws(()=>sameMeasures(...pair),/poster_translation_numbers_changed/);
});
test('stored receipt can be reconsidered without opening unrelated errors',()=>{
  assert.equal(canRecover({error_code:'poster_translation_numbers_changed'}),true);
  assert.equal(canRecover({error_code:'worker_interrupted_no_automatic_retry'}),false);
});