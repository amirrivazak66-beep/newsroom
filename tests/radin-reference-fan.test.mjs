import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedFanPlan,renderReferenceFan} from '../supabase/functions/radin-instagram-production/reference-fan.mjs';
const ls=['سیب','گلابی','موز','پرتقال','انار','به','گوجه','هلو','گیلاس','زردآلو','سایر'];
const v=['24.95','15.16','11.96','11.32','8.16','5.66','4.82','3.68','3.66','2.43','8.20'];
function make(){
 const lines=(names)=>v.map((a,i)=>names[i]+' '+a+'%'+(i===10?' 19 entries':'')).join('\n');
 const slide={index:1,unreadable:false,visual_kind:'mixed',text:lines(v.map((_,i)=>'Asset '+(i+1))),text_fa:lines(ls).replace('entries','دارایی')};
 return {source_revision:7,output_count:1,input_snapshot:{source_name:'@test',media:[{storage_path:'image-a'}]},copy:{slides:[slide],posters:[{source_index:1,headline:'ترکیب دارایی‌ها'}],reference_visual:{encoding:'segmented-fan',family:'chart',sourceIndex:1,sourceRevision:7,mediaKey:'image-a',reviewed:true,expectedRows:11,palette:'red',coverage:'complete',sourceCredit:'@test'}}};
}
test('all eleven labels, original decimals, and the Others group are kept',()=>{let p=reviewedFanPlan(make());assert.equal(p.rows.length,11);assert.deepEqual(p.rows.map(r=>r.exact),v);assert.equal(p.rows[10].count,19);});
test('OCR percentages alone do not pick a geometry',()=>{let j=make();delete j.copy.reference_visual;assert.equal(reviewedFanPlan(j),null);});
test('the review is bound to the exact revision, image and source',()=>{for(const patch of [{sourceRevision:8},{mediaKey:'stale'},{reviewed:false},{sourceCredit:'@forge'}]){let j=make();Object.assign(j.copy.reference_visual,patch);assert.throws(()=>reviewedFanPlan(j),/reference_fan_needs_review/);}});
test('detects amount changes, omitted labels and changed Others group size',()=>{for(const change of [s=>s.replace('24.95','24.96'),s=>s.replace('19','99'),s=>s.split('\n').slice(0,10).join('\n')]){let j=make();j.copy.slides[0].text_fa=change(j.copy.slides[0].text_fa);assert.throws(()=>reviewedFanPlan(j),/reference_fan_evidence_incomplete/);}});
test('a one-image review does not bless an album',()=>{let j=make();j.copy.slides.push({...j.copy.slides[0],index:2});j.input_snapshot.media.push({storage_path:'image-b'});assert.throws(()=>reviewedFanPlan(j),/reference_fan_album_coverage/);});
test('chart shares must represent a whole',()=>{let j=make();for(const k of ['text','text_fa'])j.copy.slides[0][k]=j.copy.slides[0][k].replace('24.95','34.95');assert.throws(()=>reviewedFanPlan(j),/reference_fan_evidence_incomplete/);});
test('Telegram and story each carry 11 wedges and 11 labels, not a generic template',()=>{for(const [profile,h] of [['telegram',1350],['story',1920]]){const {svg}=renderReferenceFan(make(),'data:image/png;base64,AAAA',{profile});assert.match(svg,new RegExp('height="'+h+'"'));assert.equal([...svg.matchAll(/data-slice=/g)].length,11);assert.equal([...svg.matchAll(/data-company=/g)].length,11);assert.match(svg,/۱۹ دارایی/);}});
