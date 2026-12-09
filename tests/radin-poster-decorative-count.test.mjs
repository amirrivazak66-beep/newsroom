import assert from "node:assert/strict";
import { test } from "node:test";
import {salvageDecorativeListCount,validatePosterCopy} from "../supabase/functions/radin-instagram-production/core.mjs";
const job={output_count:1,input_snapshot:{caption:"",source_caption:"",media:[{}]}};
const baseline={slides:[{index:1,text:"Things to do in your spare time: read, look and talk about watches.",unreadable:false}],posters:[{
 source_index:1,headline:"سرگرمی در اوقات فراغت",body:"فعالیت‌های اوقات فراغت شامل خواندن و صحبت درباره ساعت‌ها است.",
 highlight:"۶ فعالیت درباره ساعت",highlight_label:"کارهای اوقات فراغت",summary:"۶ فعالیت اصلی که علاقه‌مندان در وقت آزاد انجام می‌دهند",
 photo_top:0.1,photo_bottom:0.7,
}],caption:"این تصویر چند سرگرمی علاقه‌مندان را نشان می‌دهد."};
test("an inferred decorative count is removed from duplicate slots, not from content",()=>{
 const r=validatePosterCopy(baseline,job);
 assert.equal(r.posters[0].summary,"فعالیت‌های اصلی که علاقه‌مندان در وقت آزاد انجام می‌دهند");
 assert.equal(r.posters[0].highlight,"");
 assert.equal(r.posters[0].body,baseline.posters[0].body);
 assert.equal(r.posters[0].headline,baseline.posters[0].headline);
 assert.equal(r.caption,baseline.caption);
 assert.deepEqual(r.editorial_omissions,[{field:"summary",poster_index:1,reason:"decorative_count_not_supported"}]);
});
test("a sourced count stays unchanged",()=>{
 const r=validatePosterCopy({...baseline,slides:[{...baseline.slides[0],text:"6 things to do in your spare time."}]},job);
 assert.equal(r.posters[0].summary,baseline.posters[0].summary);
 assert.equal(r.posters[0].highlight,baseline.posters[0].highlight);
});
test("unsupported claims in the body, headline or caption remain guarded",()=>{
 for(const bad of [{...baseline,caption:baseline.caption+" میزان رشد ۲۰ درصد بود."},
   {...baseline,posters:[{...baseline.posters[0],body:"سهم گروه در بازار به ۴۰ درصد رسیده است."}]},
   {...baseline,posters:[{...baseline.posters[0],headline:"بیش از ۵۰ نفر در برنامه حاضر بودند"}]}])
   assert.throws(()=>validatePosterCopy(bad,job),/poster_number_not_in_source/);
});
test("different counts, list-label mismatch or additional unsupported numbers are not altered",()=>{
 for(const patch of [{highlight:"۷ فعالیت درباره ساعت"},{highlight:"۶ روش درباره ساعت"},{summary:"۶ فعالیت اصلی که برای ۴ گروه گزارش شد"}]){
   const p={...baseline.posters[0],...patch};
   assert.equal(salvageDecorativeListCount(p,text=>(String(text).match(/[۰-۹]+/g)||[])),p);
 }
});
