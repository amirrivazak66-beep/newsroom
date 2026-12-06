import test from 'node:test';
import assert from 'node:assert/strict';
import {salvageOptionalPosterClaims} from '../supabase/functions/radin-instagram-production/optional-claim-guard.mjs';
const main='ثبت‌نام دورهٔ تازهٔ آموزش اعلام شده است.';
const bad='در مراسم رونمایی ۷۳۰ نفر شرکت کردند.';
const unsupportedWords='مراسم رونمایی از شبکهٔ بین‌المللی پخش شد.';
const job={input_snapshot:{caption:'ثبت‌نام دورهٔ تازهٔ آموزش اعلام شده است.',source_caption:'برنامهٔ رسمی پذیرش و جزئیات ثبت‌نام منتشر شد.'}};
const example=()=>({slides:[{text:'ثبت‌نام دورهٔ تازهٔ آموزش اعلام شده است.'}],posters:[{headline:'آغاز ثبت‌نام',body:main,highlight:'',highlight_label:''}],caption:main+' '+bad});
test('a stand-alone supplemental claim can be removed and is accounted for; source stays intact',()=>{
 const v=example(),out=salvageOptionalPosterClaims(v,job);
 assert.equal(out.caption,main);
 assert.deepEqual(out.editorial_omissions,[{field:'caption',poster_index:0,reason:'number_not_supported'}]);
 assert.equal(out.slides[0].text,v.slides[0].text);
 assert.match(v.caption,/۷۳۰/u);
});
test('verified excerpt keeps supplementary claims and absent source match can omit nonnumeric optional claims',()=>{
 const v=example();v.caption=main+' '+unsupportedWords;
 v.optional_claims=[{field:'caption',poster_index:0,sentence:unsupportedWords,source_excerpt:''}];
 assert.deepEqual(salvageOptionalPosterClaims(v,job).editorial_omissions,[{field:'caption',poster_index:0,reason:'evidence_not_matched'}]);
 const exact='جزئیات ثبت‌نام منتشر شد.';
 v.caption=main+' '+exact;v.optional_claims[0]={field:'caption',poster_index:0,sentence:exact,source_excerpt:exact};
 assert.equal(salvageOptionalPosterClaims(v,job).caption,v.caption);
});
test('unsupported main fact, a qualifier, a dependent next sentence, and numbered claims cannot be silently removed',()=>{
 for(const caption of [bad+' '+main,main+' اما حضور ۷۳۰ نفر تأیید نشده است.',main+' '+bad+' با این حال ثبت‌نام همچنان ادامه دارد.',main+' '+bad+' این آمار قطعی نیست.',main+'\n۱. '+bad]){
  assert.throws(()=>salvageOptionalPosterClaims({...example(),caption},job),/number_not_in_source/);
 }
});
test('heading and analytical rows are never trimmed; optional numeric highlight is logged',()=>{
 const v=example();v.caption=main;
 v.posters[0].headline='جلسهٔ ۲۵۰ نفره';
 v.posters[0].graphic={rows:[{label:'شهر اول',value:'۲۵۰'}]};
 v.posters[0].highlight='۲۵۰ شرکت‌کننده';
 const out=salvageOptionalPosterClaims(v,job);
 assert.equal(out.posters[0].headline,v.posters[0].headline);
 assert.deepEqual(out.posters[0].graphic,v.posters[0].graphic);
 assert.equal(out.posters[0].highlight,'');
 assert.equal(out.editorial_omissions[0].field,'highlight');
});
