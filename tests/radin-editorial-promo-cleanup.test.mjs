import test from 'node:test';
import assert from 'node:assert/strict';
import {stripEditorialPromo} from '../supabase/functions/radin-instagram-production/editorial-promo-policy.mjs';
import {localizePosterOutput} from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
const clean='شرح داده‌ها';
test('removes calls to action and boilerplate, not substantive claims',()=>{assert.equal(stripEditorialPromo(clean+'\nلایک کنید\nاین پست را ذخیره کنید\nمنبع: Example\nمستقلاً تأیید نشده است.'),clean);assert.equal(stripEditorialPromo('اپل نتیجه را تکذیب کرد. با حمایت مالی اپل'), 'اپل نتیجه را تکذیب کرد. با حمایت مالی اپل');});
test('known optional CTA never causes a missing-row rejection',()=>{const out=localizePosterOutput({caption:clean,posters:[],slides:[{source_language:'other',text:'Research results\nSAVE THIS POST\nMore data',text_fa:'نتایج پژوهش\nداده‌های بیشتر'}]}, {input_snapshot:{}},()=>[]);assert.equal(out.persian_localization.slideText[0],'نتایج پژوهش\nداده‌های بیشتر');});