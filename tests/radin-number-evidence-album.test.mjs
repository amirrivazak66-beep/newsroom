import test from 'node:test';
import assert from 'node:assert/strict';
import {posterNumberKeys,unsupportedPosterNumberKeys} from '../supabase/functions/radin-instagram-production/poster-number-evidence.mjs';
import {continuationNumberedList,prepareNativePoster} from '../supabase/functions/radin-instagram-production/native-reproduction.mjs';
test('USD thousands punctuation is formatting, not a new ungrounded number',()=>{
 assert.deepEqual(posterNumberKeys('The price was $31,500 in 1958. It later sold for $1,200.'),['31500','1958','1200']);
 assert.deepEqual(unsupportedPosterNumberKeys('The price was $31,500 in 1958.','۳۱۵۰۰ دلار در ۱۹۵۸'),[]);
 assert.deepEqual(unsupportedPosterNumberKeys('$31,500','۳۱٬۵۰۰ دلار'),[]);
 assert.deepEqual(unsupportedPosterNumberKeys('$31,500','۳۱۶۰۰ دلار'),['31600']);
});
test('ambiguous decimal comma is not silently promoted to a thousand separator',()=>{
 assert.deepEqual(unsupportedPosterNumberKeys('3,125 kilogrammes','۳۱۲۵ کیلوگرم'),['3125']);
});
const a='۱۰ نکته\n۱. مورد اول\n۲. مورد دوم\n۳. مورد سوم\n۴. مورد چهارم\n۵. مورد پنجم';
const b='۶. مورد ششم\n۷. مورد هفتم\n۸. مورد هشتم\n۹. مورد نهم\n۱۰. مورد دهم';
test('numbering continued across original slides is rendered as one complete output',()=>{
 assert.equal(continuationNumberedList([a,b]).length,10);
 assert.equal(continuationNumberedList([a,b.replace('۶.','۷.')]).length,0);
 const poster={headline:'ده نکتهٔ مهم',kicker:'جامعه',summary:'نمونهٔ تست شماره‌گذاری'};
 const job={input_snapshot:{media:[{},{}],source_caption:''},copy:{posters:[poster],slides:[{text:a,unreadable:false},{text:b,unreadable:false}]}};
 const p=prepareNativePoster(job,poster);
 assert.equal(p.rows.length,10);
 assert.equal(p.rows.at(-1).label,'مورد دهم');
});
