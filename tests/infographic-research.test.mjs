import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseResearchResponse,validateResearchArtifact,researchInfographic,researchBotCaption,researchUrl,researchResponseDiagnostic} from '../supabase/functions/radin-infographic-export/research.mjs';
import {researchPublicationCaption} from '../supabase/functions/_shared/infographic-publication.mjs';
const urls=['https://www.starlink.com/technology','https://www.reuters.com/technology/example'];
const texts=['زمینه: استارلینک شبکه‌ای ماهواره‌ای برای ارائه خدمات اینترنت است.','زمینه: شرکت اسپیس‌ایکس توسعه‌دهنده شبکه استارلینک است.'];
function fixture({codePoints=false,search=true}={}){
 const lines=texts.map((t,i)=>t+' citeturn0search'+i+''),text=(codePoints?'🔎\n':'')+lines.join('\n');
 const annotations=lines.map((line,i)=>{const marker='citeturn0search'+i+'',start=text.indexOf(marker),end=start+marker.length;return {type:'url_citation',url:urls[i],title:'Official source',start_index:codePoints?Array.from(text.slice(0,start)).length:start,end_index:codePoints?Array.from(text.slice(0,end)).length:end}});
 return {status:'completed',output:[...(search?[{type:'web_search_call',status:'completed'}]:[]),{type:'message',content:[{type:'output_text',text,annotations}]}]};
}
test('facts require an actual completed web search and citations from two independent publishers',()=>{
 const result=parseResearchResponse(fixture());assert.equal(result.points.length,2);assert.equal(result.sources.length,2);assert.deepEqual(result.points.map(p=>p.text),texts);assert.equal(parseResearchResponse(fixture({search:false})),null);
 const f=fixture();f.output[1].content[0].annotations[1].url='https://support.starlink.com/help';assert.equal(parseResearchResponse(f),null);
});
test('Persian citation ranges work with both UTF16 and code point indexing',()=>{
 assert.ok(parseResearchResponse(fixture()));assert.ok(parseResearchResponse(fixture({codePoints:true})));
});
test('source links cannot be private, social, credentialled or invented in the text without tool annotations',()=>{
 for(const url of ['http://a.com','https://127.0.0.1/','https://a:b@example.com/','https://t.me/abc','https://internal.local/a'])assert.equal(researchUrl(url),null);
 const f=fixture();f.output[1].content[0].annotations=[];assert.equal(parseResearchResponse(f),null);
});
test('web research uses Responses web search with bounded calls and returns provenance',async()=>{
 let body;const r=await researchInfographic({title:'خبر',source:'ادعای کپشن',publishedAt:'2026-11-29',apiKey:'mock',request:async(url,options)=>{assert.match(url,/\/v1\/responses$/);body=JSON.parse(options.body);return new Response(JSON.stringify(fixture()));}});
 assert.equal(r.sources.length,2);assert.equal(body.tools[0].type,'web_search');assert.ok(body.tools[0].filters.blocked_domains.includes('radiofarda.com'));assert.ok(body.tools[0].filters.blocked_domains.includes('iranintl.com'));assert.match(body.instructions,/Never use, quote, cite/);assert.equal(body.max_tool_calls,2);assert.equal(body.store,false);assert.match(body.instructions,/NOT confirmation/);
 await assert.rejects(researchInfographic({title:'خبر',source:'ادعا',apiKey:'mock',request:async()=>new Response(JSON.stringify({status:'completed',output:[]}))}),/ارجاع قابل استفاده/);
});
test('source links remain clickable in publication caption and original claim stays explicitly unconfirmed',()=>{
 const research=parseResearchResponse(fixture()),caption=researchPublicationCaption({title:'<ادعای ارسالی>'},'@RadinNews',research);
 assert.match(caption,/تأیید مستقل/);assert.match(caption,/&lt;ادعای ارسالی&gt;/);for(const url of urls)assert.ok(caption.includes('href="'+url+'"'));assert.ok(caption.length<4096);assert.ok(caption.replace(/<[^>]*>/g,'').length<1024);
 assert.ok(researchBotCaption('خبر',research).includes(urls[0]));
 assert.throws(()=>researchPublicationCaption({title:'خبر'},'@RadinNews',{points:[{text:'bad'}],sources:[]}),/invalid/);
});
test('known properties of the same publisher are not independent sources',()=>{
 const f=fixture();f.output[1].content[0].annotations[1].url='https://www.spacex.com/updates';assert.equal(parseResearchResponse(f),null);
});
test('formatted labels and citations wrapped onto the next line keep their actual citation evidence',()=>{
 const f=fixture();const p=f.output[1].content[0];p.text=p.text.replace(/زمینه:/g,'**زمینه:**').replace(/ /g,'\n');
 p.annotations.forEach((a,i)=>{const marker='citeturn0search'+i+'';a.start_index=p.text.indexOf(marker);a.end_index=a.start_index+marker.length});
 const r=parseResearchResponse(f);assert.ok(r);assert.equal(r.points.length,2);assert.ok(r.points.every(p=>p.text.startsWith('زمینه:')));
});

test('real provider citations are accepted without demanding a decorative label or a flat annotation shape',()=>{
 const f=fixture();const p=f.output[1].content[0];p.text=p.text.replace(/زمینه: /g,'');
 p.annotations=p.annotations.map((a,i)=>{const marker='citeturn0search'+i+'',start_index=p.text.indexOf(marker);return {type:'url_citation',url_citation:{url:a.url,title:a.title,start_index,end_index:start_index+marker.length}};});
 assert.equal(parseResearchResponse(f).points.length,2);
});
test('a failed parse captures bounded source diagnostics without credentials',()=>{
 const f=fixture();f.output[1].content[0].text+=' sk-secretABC123';const debug=researchResponseDiagnostic(f);assert.equal(debug.messages.length,1);assert.equal(debug.messages[0].annotations.length,2);assert.doesNotMatch(JSON.stringify(debug),/sk-secretABC123/);assert.match(JSON.stringify(debug),/redacted/);
});
test('actual failed production response keeps both facts after citation markup is excluded from text length',async()=>{
 const {readFileSync}=await import('node:fs');const debug=JSON.parse(readFileSync(new URL('./fixtures/infographic-research-provider.json',import.meta.url),'utf8'));
 const message=debug.messages[0];
 // Older log redaction mistakenly removed part of the public Musk URL. Restore only the URL present in its citation metadata.
 message.text=message.text.replace(/\(\[investing\.com\]\([^)]+\)\)/,'([investing.com]('+message.annotations[1].url+'))');
 const result={status:'completed',output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',...message}]}]};
 const parsed=parseResearchResponse(result);assert.ok(parsed);assert.equal(parsed.points.length,2);assert.equal(parsed.sources.length,2);assert.ok(parsed.points.every(p=>p.text.length<=170));assert.ok(parsed.points.some(p=>p.text.includes('واشنگتن')));assert.ok(parsed.points.some(p=>p.text.includes('رویترز')));assert.ok(parsed.points.every(p=>!p.text.includes('apple.news')&&!p.text.includes('investing.com')));
});
test('public source URLs containing Musk are not mistaken for API keys in diagnostics',()=>{
 const f=fixture();f.output[1].content[0].text='https://example.org/news/musk-to-alter-starlink-service';assert.ok(researchResponseDiagnostic(f).messages[0].text.includes('musk-to-alter-starlink-service'));
});
test('previous rejected provider evidence can be recovered without another web search',async()=>{
 const {readFileSync}=await import('node:fs');const {recoverResearchDiagnostic}=await import('../supabase/functions/radin-infographic-export/research.mjs');const debug=JSON.parse(readFileSync(new URL('./fixtures/infographic-research-provider.json',import.meta.url),'utf8'));
 const result=recoverResearchDiagnostic(debug,'2026-11-28T22:16:39Z');assert.ok(result);assert.equal(result.points.length,2);assert.equal(result.researched_at,'2026-11-28T22:16:39Z');
});
test('the actual rejected Persian citation URL is preserved and recovered from its recorded annotation',async()=>{
 const {readFileSync}=await import('node:fs');const {recoverResearchDiagnostic}=await import('../supabase/functions/radin-infographic-export/research.mjs');const debug=JSON.parse(readFileSync(new URL('./fixtures/infographic-research-long-persian-url.json',import.meta.url),'utf8'));
 const result=recoverResearchDiagnostic(debug,'2026-11-29T09:03:12Z');assert.ok(result);assert.equal(result.sources.length,2);const source=result.sources.find(s=>s.url.includes('didbaniran.ir'));assert.ok(source);assert.ok(source.url.length>500);assert.equal(researchUrl(source.url),source.url);assert.ok(researchPublicationCaption({title:'خبر'},'@RadinNews',result).includes(source.url.replace(/&/g,'&amp;')));
});
test('long cited URLs keep a compact visible photo caption without truncating their evidence links',()=>{
 const result=parseResearchResponse(fixture());result.sources.forEach((s,i)=>{const old=s.url;const url='https://source'+i+'.example/article/'+('a'.repeat(1900));s.url=url;result.points.forEach(p=>p.source_urls=p.source_urls.map(u=>u===old?url:u));});
 assert.ok(validateResearchArtifact(result));const caption=researchPublicationCaption({title:'خبر'},'@RadinNews',result);assert.ok(caption.replace(/<[^>]*>/g,'').length<1024);assert.ok(caption.length<16384);for(const source of result.sources)assert.ok(caption.includes(source.url));
 assert.equal(researchUrl('https://example.org/'+('a'.repeat(2050))),null);
});
