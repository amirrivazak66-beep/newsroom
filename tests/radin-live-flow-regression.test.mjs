import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {localizePosterOutput} from "../supabase/functions/radin-instagram-production/poster-persian-localization.mjs";
const en="Ways to\nstay focused\nat home\n1. Start for 5 minutes\n2. Take a break\n3. Use a timer";
const fa="راه‌های تمرکز در خانه\n۱. کار را ۵ دقیقه شروع کنید\n۲. استراحت کنید\n۳. از زمان‌سنج استفاده کنید";
const tr=(a,b)=>localizePosterOutput({caption:"پیشنهادهایی برای تمرکز در خانه",slides:[{index:1,text:a,text_fa:b,source_language:"other"}],posters:[]},{input_snapshot:{}},()=>[]).persian_localization.slideText[0];
test("three OCR heading lines can be one logical headline only when the ordered body still matches",()=>{
  assert.equal(tr(en,fa),fa);
  assert.throws(()=>tr(en,fa.replace("۲. استراحت کنید\n","")),/poster_translation_slide_alignment/);
  assert.throws(()=>tr(en,fa.replace("۳. از زمان‌سنج","۴. از زمان‌سنج")),/poster_translation_slide_alignment/);
  assert.throws(()=>tr(en.replace("Take a break","Take a break\nDo not skip it."),fa),/poster_translation_slide_alignment/);
  assert.throws(()=>tr(en,fa.replace("۵ دقیقه","۶ دقیقه")),/poster_translation_numbers_changed/);
  assert.throws(()=>tr(en,fa.replace("۵ دقیقه","۵ ساعت")),/poster_translation_unit_changed/);
  assert.throws(()=>tr(en.replace("at home","on January 8"),fa),/poster_translation_datetime_changed/);
  assert.throws(()=>tr("Map heading\nCity A 30 °C\nCity B 26 °C","نقشهٔ دو شهر؛ ۳۰ و ۲۶ درجهٔ سانتی‌گراد"),/poster_translation_slide_alignment/);
});
test("the deployed source validates each input and refuses generic graphic output before review/queue",()=>{
  const producer=readFileSync(new URL("../supabase/deployments/archive/radin-instagram-production-v24/index.ts",import.meta.url),"utf8");
  const api=new Function(producer.replace(/^import .+;\n/gm,"").split("Deno.serve(")[0]+"\nreturn {publicPosterView,designReviewReason,approvalBoundPoster};")();
  const make=(kinds)=>({state:"review",input_snapshot:{media:kinds.map(()=>({storage_path:"a"}))},
   copy:{slides:kinds.map((kind,i)=>({index:i+1,text:"text",visual_kind:kind,unreadable:false})),posters:[{source_index:1,graphic:{kind:"none"}}]},provider_receipt:{internal:true}});
  for(let n=1;n<=10;n++) for(let i=0;i<n;i++) for(const kind of ["illustrated_list","table","chart","diagram","timeline","mixed","designed","map","unknown","photo","text"]) {
    const kinds=Array(n).fill("photo");kinds[i]=kind;
    const expect=kind==="map"?"reference_map_needs_review":kind==="unknown"?"reference_visual_inventory_incomplete":kind==="photo"||kind==="text"?null:"reference_visual_rebuild_needs_review";
    assert.equal(api.designReviewReason(make(kinds)),expect);
  }
  const check=make(["photo","illustrated_list"]);api.publicPosterView(check);
  assert.equal(check.visual_review,"reference_visual_rebuild_needs_review");assert.equal(check.provider_receipt,undefined);
  const old=make([undefined]);old.copy.slides[0].text="Heading\n1. One\nnotes\n2. Two\n3. Three\n4. Four";
  assert.equal(api.designReviewReason(old),"reference_visual_rebuild_needs_review");
  const map=make(["map"]);map.copy.reference_visual={family:"map",reviewed:true,sourceIndex:1,mediaKey:"a"};
  assert.equal(api.designReviewReason(map),null);map.copy.reference_visual.mediaKey="b";
  assert.equal(api.designReviewReason(map),"reference_map_needs_review");
  const digest="a".repeat(64), manual=make(["illustrated_list"]);manual.state="ready";manual.output_count=1;
  manual.outputs=[{type:"photo",render_version:"user-approved-artwork-v1",sha256:digest}];manual.provider_receipt={manual_artwork:{approved:true,sha256:digest}};
  assert.ok(api.approvalBoundPoster(manual));manual.outputs[0].sha256="b".repeat(64);assert.ok(!api.approvalBoundPoster(manual));
});
test("bot shows a design-review explanation, no render button and no additional read charge",async()=>{
 const hook=readFileSync(new URL("../supabase/deployments/archive/radin-telegram-webhook-v154/index.ts",import.meta.url),"utf8");
 const start=hook.indexOf("async function handleInstagramProduction"), end=hook.indexOf("\n}",start);
 const handler=new Function("const withTomanDisplay=(_d,t)=>t;\n"+hook.slice(start,end+2)+"\nreturn handleInstagramProduction;")();
 const seen=[];const id="11111111-1111-1111-1111-111111111111";
 await handler({db:{},telegram:async(m,p)=>seen.push(p),answerCallback:async()=>{},update:{callback_query:{data:"igp:status:"+id,from:{id:123},message:{chat:{id:123,type:"private"}}}},staffIds:["123"],request:async()=>({job:{id,item_id:id,state:"review",copy:{caption:"متن ذخیره‌شده"},visual_review:"reference_visual_rebuild_needs_review"}})});
 assert.ok(seen[0].text.includes("خواندن پولی تکرار نمی‌شود"));
 assert.ok(seen[0].text.includes("قالب عمومی جایگزین نمی‌شود"));
 assert.ok(!JSON.stringify(seen[0].reply_markup).includes("igp:render"));
});
