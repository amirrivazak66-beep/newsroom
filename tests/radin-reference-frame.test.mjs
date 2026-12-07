import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRadinReferencePrompt } from "../supabase/functions/radin-instagram-production/radin-reference-art-prompt.mjs";
const code=readFileSync(new URL("../supabase/functions/radin-instagram-production/radin-reference-art-live.mjs",import.meta.url),"utf8");
const frame=new Function(code.slice(code.indexOf(" function frame("),code.indexOf("\n const run=async"))+"\nreturn frame;")();
test("Radin frame uses exact aspect ratios, independent geometry, and topic-dependent design",()=>{
 const a=frame("data:image/png;base64,AA==",false,"data:image/png;base64,AQ==","انگیزه","روان‌شناسی"), b=frame("data:image/png;base64,AA==",true,"data:image/png;base64,AQ==","سلامت","هورمون‌ها");
 assert.match(a,/viewBox="0 0 1080 1350"/);assert.match(b,/viewBox="0 0 1080 1920"/);assert.match(a,/#b65320/);assert.match(b,/#167a78/);
 assert.doesNotMatch(a,/M85 1838C/);assert.match(b,/M85 1838C/);for(const v of [a,b]){assert.match(v,/@RadinNews/);assert.match(v,/khabarradin\.ir/);assert.match(v,/تولید محتوا و بازطراحی/);}
 assert.match(createRadinReferencePrompt({slideCount:1,translatedSlides:[{text:"نمونه"}]}).prompt,/STORY \/ 9:16 — The final output is 1080×1920/);
});
