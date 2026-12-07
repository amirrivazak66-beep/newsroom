import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localizePosterOutput} from '../supabase/functions/radin-instagram-production/poster-persian-localization.mjs';
function tr(a,b){
 return localizePosterOutput({caption:'این یک توضیح فارسی است',slides:[{index:1,text:a,text_fa:b,source_language:'other'}],posters:[]},{input_snapshot:{}},()=>[]);
}
test('clock nouns are not duration, but a real hour unit is still verified',()=>{
 tr('Your internal clock may wake you before the alarm clock','ساعت درونی بدن ممکن است قبل از زنگ ساعت شما را بیدار کند.');
 tr('Wait 2 hours and then check your alarm clock','۲ ساعت صبر کنید و بعد زنگ ساعت را بررسی کنید.');
 tr('It returned within hours','در عرض چند ساعت برگشت.');
 tr('hour','ساعت');
 assert.throws(()=>tr('Wait 2 hours and check the clock','۲ دقیقه صبر کنید و ساعت دیواری را چک کنید.'),/poster_translation_unit_changed/);
 assert.throws(()=>tr('It returned within hours','به سرعت برگشت.'),/poster_translation_unit_changed/);
 assert.equal(tr('Wait 2 hours','دو ساعت صبر کنید.').persian_localization.slideText[0],'دو ساعت صبر کنید.');
 assert.throws(()=>tr('The distance is 2 kilometers','فاصله ۲ مایل است.'),/poster_translation_unit_changed/);
});
test('photo-labelled numbered carousels with a cover and an outro retain their structural review gate',()=>{
 const s=readFileSync(new URL('../supabase/deployments/archive/radin-instagram-production-v26/index.ts',import.meta.url),'utf8');
 const api=new Function(s.replace(/^import .+;\n/gm,'').split('Deno.serve(')[0]+'\nreturn {forwardedAlbumHasNumberedStructure,designReviewReason};')();
 const j=(lines)=>({copy:{slides:lines.map(text=>({text,visual_kind:'photo'})),posters:[{source_index:1,graphic:{kind:'none'}}]}});
 const actual=['Cover',...Array.from({length:8},(_,i)=>(i+1)+'. A slide heading and its illustration.'),'Outro'];
 assert.equal(api.designReviewReason(j(actual)),'reference_visual_rebuild_needs_review');
 for(const negative of [['Cover','1. One','3. Three','4. Four','Outro'],['1. One','Next','2. Two','3. Three'],['12. Twelve','13. Thirteen','14. Fourteen']]){
  assert.equal(api.forwardedAlbumHasNumberedStructure(j(negative).copy.slides),false);
 }
});
