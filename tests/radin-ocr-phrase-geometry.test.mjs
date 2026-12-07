import test from 'node:test';
import assert from 'node:assert/strict';
import {readOcrWords,localizePhraseBoxes} from '../supabase/functions/radin-instagram-production/ocr-phrase-geometry.mjs';
function row(x,y,w,h,word,c=95){return ['5','1','1','1','1','1',x,y,w,h,c,word].join('\t')}
const primary=[row(90,60,21,80,'|'),row(137,60,79,80,'AM'),row(249,60,242,80,'ENOUGH'),row(70,230,18,35,'I'),row(105,230,55,35,'have'),row(65,274,176,35,'unreadable',12)];
const duplicate=[row(90,61,21,80,'|'),row(68,274,175,35,'weaknesses')];
const q={sources:['I AM ENOUGH','I have weaknesses'],translations:['من کافی هستم','ضعف‌هایی دارم'],ocrPasses:[primary.join('\n'),duplicate.join('\n')],width:800,height:1000};
test('two OCR passes recover exact saved phrases with per-word positions',()=>{
 const r=localizePhraseBoxes(q);assert.deepEqual(r.map(x=>x.index),[1,2]);
 assert.equal(r[0].wordBoxes.length,3);assert.equal(r[1].wordBoxes.length,3);assert.equal(r[1].wordBoxes.at(-1).y,274);
});
test('unmatched text never releases a partial translation',()=>{assert.throws(()=>localizePhraseBoxes({...q,ocrPasses:[q.ocrPasses[0]]}),/geometry_missing_2/);});
test('refuses to assemble matching tokens that belong to distant regions',()=>{
 const far=[row(670,840,120,30,'weaknesses')].join('\n');
 assert.throws(()=>localizePhraseBoxes({...q,ocrPasses:[q.ocrPasses[0],far]}),/geometry_missing_2/);
});
test('low confidence, out-of-bounds and duplicate measurements do not fabricate additional editable regions',()=>{
 assert.equal(readOcrWords(row(50,90,30,34,'bad',12)).length,0);
 assert.throws(()=>localizePhraseBoxes({...q,width:150}),/geometry_missing/);
 assert.equal(localizePhraseBoxes(q).length,2);
});
