import test from 'node:test';
import assert from 'node:assert/strict';
import {localizePosterOutput} from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
function z(a,b){return localizePosterOutput({caption:"این یک گزارش فارسی است",slides:[{index:1,source_language:"other",text:a,text_fa:b}],posters:[]},{input_snapshot:{}},()=>[]).persian_localization.slideText[0]}
test('percent has a currency ticker label, not a currency measure',()=>assert.equal(z('USD | 89.2 %','۸۹.۲٪'),'۸۹.۲٪ · USD'));
test('real amount, number and units remain validated',()=>{assert.throws(()=>z('USD | 89.2 %','۸.۲٪'),/numbers_changed/);assert.throws(()=>z('USD 95','۹۵'),/unit_changed/);});
test('recognized standalone promotional rows do not block an editorial body or ad-only slide',()=>{assert.equal(z('TOTAL DEPOSITS\nDOWNLOAD THE INDIA IPO APP','کل سپرده‌ها'),'کل سپرده‌ها');assert.equal(z('FOR MORE SUCH FINANCIAL UPDATES\nDOWNLOAD THE INDIA IPO APP',''),'');assert.throws(()=>z('Research followed 24 customers',''),/alignment/);});
