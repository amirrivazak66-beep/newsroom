import {test} from 'node:test';import assert from 'node:assert/strict';
import {blockedNewsSource,blockedNewsResearch,BLOCKED_NEWS_SOURCE_DOMAINS} from '../supabase/functions/_shared/news-source-policy.mjs';
import {researchUrl,validateResearchArtifact} from '../supabase/functions/radin-infographic-export/research.mjs';
import {researchPublicationCaption} from '../supabase/functions/_shared/infographic-publication.mjs';
test('all blocked publishers and their subdomains are excluded',()=>{
 for(const domain of BLOCKED_NEWS_SOURCE_DOMAINS){assert.equal(blockedNewsSource({url:'https://'+domain+'/article'}),true);assert.equal(blockedNewsSource({url:'https://news.'+domain+'/article'}),true);assert.equal(researchUrl('https://'+domain+'/article'),null);}
});
test('publisher names, Persian spellings, attribution and encoded redirects cannot launder blocked sources',()=>{
 for(const title of ['Radio Farda','رادیو فردا','Voice of America','صدای آمریکا','صدای امریکا','ایران اینترنشنال','Iran International','Manoto TV','ManotoNews','Radio–Farda','من‌و‌تو'])assert.equal(blockedNewsSource({title}),true,title);
 assert.equal(blockedNewsSource({url:'https://example.org/?u=https%3A%2F%2Firanintl.com%2Fnews'}),true);
 assert.equal(blockedNewsSource({text:'زمینه: رادیو فردا در سال گذشته گزارش داد که این رویداد برگزار شد.'}),true);
 assert.equal(blockedNewsSource({text:'به گزارش شبکه من و تو این خبر منتشر شد.'}),true);
 assert.equal(blockedNewsSource({text:'این موضوع در گفت‌وگوی من و تو مطرح شد.'}),false);
 for(const url of ['https://reuters.com/','https://apnews.com/','https://irna.ir/','https://notradiofarda.com/'])assert.equal(blockedNewsSource({url}),false);
});
test('cached and syndicated evidence is rejected before graphic generation or publication caption formatting',()=>{
 const research={points:[{text:'زمینه: یک گزارش معتبر درباره موضوع خبری منتشر شده است.',source_urls:['https://example.org/repost']},{text:'زمینه: مقام مسئول اعلام کرد که بررسی موضوع ادامه دارد.',source_urls:['https://reuters.com/report']}],sources:[{url:'https://example.org/repost',title:'Radio Farda — archived report'},{url:'https://reuters.com/report',title:'Reuters'}]};
 assert.equal(blockedNewsResearch(research),true);assert.equal(validateResearchArtifact(research),null);assert.throws(()=>researchPublicationCaption({title:'خبر'},'@RadinNews',research),/blocked_source_policy/);
});
