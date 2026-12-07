import test from 'node:test';
import assert from 'node:assert/strict';
import {localizePosterOutput} from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
function tr(text,text_fa){return localizePosterOutput({caption:'یک پیش‌نویس فارسی',posters:[],slides:[{source_language:'other',text,text_fa}]},{input_snapshot:{}},()=>[]).persian_localization.slideText[0]}
test('noneditorial lines never substitute for missing factual rows',()=>assert.throws(()=>tr('Sample infographic\nSAVE THIS POST\nFirst item\nSecond item','اینفوگرافیک نمونه\nمورد اول'),/alignment/));
test('regular footers are not discarded',()=>assert.throws(()=>tr('Sample infographic\nFirst item\nStudy followed 20 participants','اینفوگرافیک نمونه\nمورد اول'),/alignment/));