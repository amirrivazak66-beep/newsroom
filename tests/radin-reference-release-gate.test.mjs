import test from "node:test";
import assert from "node:assert/strict";
import {referenceReleaseDecision} from "../supabase/functions/radin-instagram-production/reference-release-gate.mjs";
const job = (kinds, texts = []) => ({
 input_snapshot: {media: kinds.map(() => ({}))},
 copy: {slides: kinds.map((visual_kind, i) => ({ index: i+1, unreadable: false, visual_kind, text: texts[i] || "" })), posters: [{graphic:{kind:"none"}}]},
});
const review = j => assert.deepEqual(referenceReleaseDecision(j), {mode:"review",reason:"reference_visual_rebuild_needs_review"});
test("any designed slide prevents text-only/card delivery for input counts 1 through 10", () => {
 for(let n=1;n<=10;n++){
  for(let i=0;i<n;i++){
   for(const kind of ["table","chart","designed","mixed","timeline","diagram","map","illustrated-list"]){
    const kinds=Array(n).fill("photo"); kinds[i]=kind; review(job(kinds));
   }
  }
 }
});
test("Buffett numbered material cannot pass even if the image classifier marks photos", () => {
 const a="1. Five cans\n2. Breakfast\n3. Omaha home\n4. First share\n5. Harvard";
 const b="۶. پین‌بال\n۷. ایمیل\n۸. ساز\n۹. بریج\n۱۰. خیریه";
 review(job(["photo"], [a])); review(job(["photo","photo"], [a,b]));
 review(job(["photo","photo"], ["Portrait",b]));
});
test("numbered structured content even when the ordinal is on its own line", () => {
 review(job(["photo"], ["6\nPinball\n7\nEmail\n8\nUkulele"]));
});
test("explicit plain images/copy proceed; unknown or incomplete inventories are held", () => {
 assert.deepEqual(referenceReleaseDecision(job(["photo","text"])), {mode:"plain"});
 assert.equal(referenceReleaseDecision(job([undefined])).reason,"reference_visual_inventory_incomplete");
 const missing=job(["photo","photo"]); missing.copy.slides.pop();
 assert.equal(referenceReleaseDecision(missing).reason,"reference_visual_inventory_incomplete");
 const duplicate=job(["photo","photo"]); duplicate.copy.slides[1].index=1;
 assert.equal(referenceReleaseDecision(duplicate).reason,"reference_visual_inventory_incomplete");
});
test("map receipt cannot release an unhandled region of an album or a generic render", () => {
 const map={version:"radin-reference-map-v1",svg:"<svg/>"};
 assert.deepEqual(referenceReleaseDecision(job(["designed"]),map),{mode:"reference"});
 assert.equal(referenceReleaseDecision(job(["designed","photo"]),map).mode,"review");
 assert.equal(referenceReleaseDecision(job(["designed"]),{...map,version:"generic-v1"}).mode,"review");
});
test("provider-supplied visible graphic is not ignored even when every slide looks plain", () => {
 const j=job(["photo"]);j.copy.posters[0].graphic.kind="table";review(j);
});
