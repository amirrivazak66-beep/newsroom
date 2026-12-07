import test from 'node:test';
import assert from 'node:assert/strict';
import {wireGtaTitleNumber} from '../supabase/functions/radin-instagram-production/wire-gta-title-number.mjs';
const old=`function posterNumberKeys(s){return String(s).replace(/[۶٦]/g,'6').match(/\\d+/gu)||[];}
function unsupportedPosterNumberKeys(source,text){
 const supported=new Set(posterNumberKeys(source));
 return [...new Set(posterNumberKeys(text).filter(n=>!supported.has(n)))];
}`;
const f=new Function(wireGtaTitleNumber(old)+"\nreturn unsupportedPosterNumberKeys;")();
test('a verified Roman series name never authorizes unrelated numeric claims',()=>{
 assert.deepEqual(f('GTA VI','نام بازی جی‌تی‌ای ۶'),[]);
 assert.deepEqual(f('GTA VI','GTA 6 و فروش ۶ میلیارد دلار'),['6']);
 assert.deepEqual(f('GTA V','جی‌تی‌ای ۶'),['6']);
 assert.deepEqual(f('GTA VI','جی‌تی‌ای ۶٫۳'),['6','3']);
});
