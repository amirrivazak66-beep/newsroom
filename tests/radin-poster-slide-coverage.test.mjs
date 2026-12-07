import test from "node:test";
import assert from "node:assert/strict";
import {restoreVerifiedPromoSlots} from "../supabase/functions/radin-instagram-production/wire-poster-slide-coverage.mjs";
test("only a reviewed ad with a matching source revision and digest can fill a skipped slide",()=>{
  const slides=[{index:1,text:"محتوای سردبیری"}], input={slides};
  const media=[{type:"photo",storage_path:"one"},{type:"photo",storage_path:"two"}];
  const job={source_revision:3,input_snapshot:{media}};
  const fix={index:2,kind:"promotion_only",source_revision:3,sha256:"a".repeat(64),transcription:"برای مطالب بیشتر این صفحه را دنبال کنید."};
  const r={_radin_reviewed_promo_slots:[fix],_radin_visual_measurements:[{}, {mediaKey:"two",sha256:"a".repeat(64)}]};
  assert.equal(restoreVerifiedPromoSlots(input,r,job).slides[1].promotion_only,true);
  assert.equal(restoreVerifiedPromoSlots(input,r,job).slides[0],slides[0]);
  assert.equal(restoreVerifiedPromoSlots(input,{},job),input);
  assert.equal(restoreVerifiedPromoSlots(input,r,{...job,source_revision:4}),input);
  fix.sha256="b".repeat(64);assert.equal(restoreVerifiedPromoSlots(input,r,job),input);
});
