import test from 'node:test';
import assert from 'node:assert/strict';
import {localizePosterOutput} from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
function translate(text,text_fa){return localizePosterOutput({caption:'یک پیش‌نویس فارسی',posters:[],slides:[{source_language:'other',text,text_fa}]},{input_snapshot:{}},()=>[]).persian_localization.slideText[0]}
const chrome='Example | @unit.test | Instagram Follow Us For More';
const body='Sample infographic\nFirst item\nSecond item';
const fa='اینفوگرافیک نمونه\nمورد اول\nمورد دوم';
test('social header and save footer do not count as content rows',()=>assert.equal(translate(chrome+'\n'+body+'\nSAVE THIS POST',fa),fa));
test('body omissions are not excused by social chrome',()=>assert.throws(()=>translate(chrome+'\n'+body+'\nSAVE THIS POST','اینفوگرافیک نمونه\nمورد دوم'),/alignment/));
test('ordinary footer claims are not ignored',()=>assert.throws(()=>translate(body+'\nStudy followed 20 participants',fa),/alignment/));
test('a CTA in the middle is not discarded',()=>assert.throws(()=>translate('Sample infographic\nSAVE THIS POST\nFirst item\nSecond item',fa),/alignment/));