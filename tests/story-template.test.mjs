import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildStorySvg,storyLayout} from '../supabase/functions/radin-instagram-export/story-template.mjs';
const imageData='data:image/jpeg;base64,YWJj';
test('story is composed from original image on native 1080x1920 canvas',()=>{
 const svg=buildStorySvg({imageData,title:'تیتر خبر',summary:'متن خبر'});
 assert.match(svg,/width="1080" height="1920"/);assert.match(svg,/@RadinNews/);
 assert.match(svg,/خبر امروز/);assert.doesNotMatch(svg,/پیشنهاد طراحی|khabarradin|#a91e2b/);
 assert.equal((svg.match(/<image /g)||[]).length,1);
});
test('short, long, unbroken and mixed headlines fit reserved area',()=>{
 for(const title of ['خبر کوتاه','رایزنی روسیه و سودان جنوبی برای مهار بحران غذا','متن خبر بسیار طولانی '.repeat(12),'آ'.repeat(290),'AI 2026؛ خبر تازه درباره فناوری']){
 const layout=storyLayout({title,summary:'این خبر در نشست امروز بررسی شد.'});
 assert.ok(layout.headline.length*(layout.size+22)<=455);
 assert.ok(layout.description.length<=3);
 }
});
test('untrusted text is escaped and URLs and handles do not enter the graphic',()=>{
 const svg=buildStorySvg({imageData,title:'خبر & گزارش',summary:'متن <script>alert</script> https://example.com @othernews'});
 assert.match(svg,/&amp;/);assert.doesNotMatch(svg,/<script>|example.com|@othernews/);
 assert.throws(()=>buildStorySvg({imageData:'https://example.com',title:'خبر'}));
 assert.throws(()=>storyLayout({title:'آ'.repeat(301)}));
});

test('header occupies a separate upper-right band; long summaries fail instead of clipping',()=>{
 const svg=buildStorySvg({imageData,title:'خبر',summary:'جمله کامل است.'});
 assert.match(svg,/<image [^>]*y="300"/);
 assert.match(svg,/<text x="1000" y="250" text-anchor="end"[^>]*>خبر امروز/);
 assert.throws(()=>storyLayout({title:'خبر',summary:'خلاصه خبر '.repeat(200)}),/never truncate/);
});
test('three distinct reels layouts preserve full text and fit portrait safe area',()=>{
 const results=[];
 for(let variant=0;variant<3;variant++){
  const title='رایزنی روسیه و سودان جنوبی برای مهار بحران غذا';const summary='این خبر در نشست امروز بررسی شد.';
  const layout=storyLayout({title,summary,variant});assert.equal(layout.description.join(' '),summary);
  assert.ok(layout.headline.length*(layout.size+22)<=(variant===1?355:455));
  results.push(buildStorySvg({imageData,title,summary,variant}));
 }
 assert.equal(new Set(results).size,3);assert.match(results[1],/width="920" height="680"/);assert.match(results[2],/x="990".*text-anchor="end"/);
});
