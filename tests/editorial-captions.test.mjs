import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../supabase/functions/_shared/editorial.ts';
const payload={title:'تیتر',body:'متن خبر',source_type:'telegram',category:'عمومی',source_name:'source.example',graphic_url:'https://image.example/a',original_image_url:'https://image.example/b'};
test('long Persian captions fit Telegram and never split HTML entities',()=>{const caption=e.editorialCaption({...payload,body:'خبر <مهم> & "آزمون" '.repeat(300)},'@radinnews');assert.ok(caption.length<=1024);assert.ok(caption.includes('📣 @RadinNews| khabarradin.ir'));assert.equal(/&(?!amp;|lt;|gt;|quot;|#39;)/.test(caption),false);});
test('empty generated summary falls back to original caption, single line falls back to title',()=>{assert.equal(e.canonicalEditorial({...payload,telegram_translation_language:'ar',rewritten_text:'',original_summary:'متن اصلی'}).body,'متن اصلی');assert.equal(e.canonicalEditorial({title:'خبر تک خطی',source_type:'telegram'}).body,'خبر تک خطی');});
test('published caption has body and channel, without source footer',()=>{assert.ok(e.editorialCaption(payload,'@radinnews').includes('متن خبر'));assert.ok(!e.editorialCaption(payload,'@radinnews').includes('source.example'));});

test('Telegram first-line title is retained even when remaining body is only a source signature',()=>{const caption=e.editorialCaption({...payload,title:'با شنا به محل کار می‌روند',body:'Polaris'},'@radinnews');assert.ok(caption.includes('با شنا به محل کار می‌روند'));});
test('forwarded Akharinkhabar signature is stripped from incoming text and older sealed publication payloads',()=>{
 for(const source of ['@Akharinkhabar | akharinkhabar.ir','@AKHARINKHABAR | WWW.AKHARINKHABAR.IR','@Akharinkhabar | https://akharinkhabar.ir/news/123','@Akharinkhabar\nhttps://www.akharinkhabar.ir/']){
 const raw='خبر مهم امروز\n'+source;assert.equal(e.cleanEditorialBody(raw,'telegram'),'خبر مهم امروز');const caption=e.editorialCaption({...payload,body:raw},'@radinnews');assert.doesNotMatch(caption,/akharinkhabar|https?:/i);assert.ok(caption.endsWith('📣 @RadinNews| khabarradin.ir'));}
 assert.equal(e.cleanEditorialBody('خبر دربارهٔ akharinkhabar.ir.example و قیمت ۱۲.۵','telegram'),'خبر دربارهٔ akharinkhabar.ir.example و قیمت ۱۲.۵');
 assert.ok(e.editorialCaption(payload,'@OtherChannel').endsWith('📣 @OtherChannel'));assert.doesNotMatch(e.editorialCaption(payload,'@OtherChannel'),/khabarradin/);assert.doesNotMatch(e.editorialCaption(payload,'@RadinNews',true),/khabarradin/);
});
test('native Instagram video and long-caption fallback retain exact Radin signature',async()=>{const {instagramPublicationPlan}=await import('../supabase/functions/_shared/instagram-media.mjs');for(const body of ['متن خبر','متن بلند '.repeat(400)]){const p=instagramPublicationPlan({title:'تیتر خبر',body,source_name:'sample',instagram_media:[{index:0,type:'video',file_id:'telegram_video_file'}]},'@radinnews');assert.ok(p[0].body.caption.endsWith('📣 @RadinNews| khabarradin.ir'));}});
