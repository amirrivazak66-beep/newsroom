import test from "node:test";
import assert from "node:assert/strict";
import {STUDIO_EDITORIAL_PROMPT,STUDIO_PRESET,renderStudioAss} from "./radin-studio-subtitles.mjs";
const texts=["کد","ورود","۳.۵.","کجاست؟"];
const raw={text:texts.join(" "),endMs:1950,
  words:texts.map((text,i)=>({text,startMs:100+i*450,endMs:400+i*450}))};
test("approved subtitle style is deterministic, high contrast and bounded",()=>{
  const {ass,displayedWords}=renderStudioAss([raw]);
  assert.equal(displayedWords,4);
  assert.equal(STUDIO_PRESET.size,140);
  assert.match(ass,/Noto Sans Arabic,140/);
  assert.match(ass,/\\pos\(269,1187\).*\\p1/);
  assert.match(ass,/\u202b/);
  assert.match(ass,/\\xshad0\\yshad10/);
  assert.equal((ass.match(/Dialogue: 0/g)||[]).length,4);
  assert.match(ass,/0:00:00\.10,0:00:00\.55/);
  assert.match(ass,/کجاست؟/);
  assert.match(ass,/۳\.۵(?!\.)/);
  assert.doesNotMatch(ass,/۳\.۵\./);
  assert.match(STUDIO_EDITORIAL_PROMPT,/first scene/);
});
test("rejects replaced script words, untrusted markup, and broken word timing",()=>{
  assert.throws(()=>renderStudioAss([{...raw,text:"متن دیگری"}]),/mismatch/);
  assert.throws(()=>renderStudioAss([{text:"{ناامن}",words:[{text:"{ناامن}",startMs:0,endMs:50}]}]),/timing_review/);
  assert.throws(()=>renderStudioAss([{text:"ژست",words:[{text:"ژست",startMs:50,endMs:10}]}]),/timing_review/);
});
test("reflows larger copy without shrinking or overflowing more than two rows per caption",()=>{
  const t=["گوشی","از","سایت","کد","ورود","نمی‌گیرد","و","خودش","آن","را","می‌سازد"];
  const {ass,displayedWords}=renderStudioAss([{text:t.join(" "),words:t.map((text,i)=>({text,startMs:i*200,endMs:i*200+180}))}]);
  assert.equal(displayedWords,t.length);
  assert.ok(ass.split("\n").filter(l=>l.startsWith("Dialogue: 0")).every(l=>l.split("\\N").length<=2));
});
test("reflows wide words even in a short subtitle",()=>{
  const words=["WhatsApp","Web"].map((text,i)=>({text,startMs:i*500,endMs:(i+1)*500}));
  const {ass,displayedWords}=renderStudioAss([{text:"WhatsApp Web",words}]);
  assert.equal(displayedWords,2);
  const dialogues=ass.split("\n").filter(line=>line.startsWith("Dialogue: 0"));
  assert.ok(dialogues.every(line=>line.includes("WhatsApp")&&line.includes("\\N")&&line.includes("Web")));
});
