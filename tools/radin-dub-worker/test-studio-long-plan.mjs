import assert from "node:assert/strict";
import {test} from "node:test";
import {planLongStudio} from "./studio_long_plan.mjs";
const fa="این متن فارسی باید با زمان خودش بماند.";
const check=(q,d)=>{
 assert.equal(q.parts[0].startMs,0);
 assert.equal(q.parts.at(-1).endMs,d);
 assert.ok(q.parts.every((p,i)=>p.endMs-p.startMs<=36000&&p.characters<=650&&(!i||p.startMs===q.parts[i-1].endMs)));
};
test("covers a three-minute video without losing text or inventing speech",()=>{
 const cues=Array.from({length:20},(_,i)=>({startMs:i*8000,endMs:i*8000+6000,text:fa}));
 const q=planLongStudio(cues,180000);check(q,180000);
 assert.equal(q.parts.map(p=>p.text).join(" ").trim().replace(/\s+/g," "),cues.map(c=>c.text).join(" "));
});
test("handles a long input cue and larger silent gaps without losing the source timeline",()=>{
 const long=Array(80).fill(fa).join(" ");
 const q=planLongStudio([{startMs:90000,endMs:190000,text:long}],240000);
 check(q,240000);
 assert.equal(q.parts.filter(p=>p.needsSpeech).map(p=>p.text).join(" ").replace(/\s+/g," "),long);
 assert.ok(q.parts.some(p=>!p.needsSpeech));
});
test("refuses overlapping or out-of-range timings",()=>{
 const cue={startMs:0,endMs:1000,text:fa};
 assert.throws(()=>planLongStudio([cue,{...cue,startMs:800,endMs:1200}],2000));
 assert.throws(()=>planLongStudio([cue],999));
});
