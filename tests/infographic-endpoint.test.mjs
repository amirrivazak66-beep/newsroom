import {NEWS_SOURCE_POLICY_VERSION,blockedNewsSource} from '../supabase/functions/_shared/news-source-policy.mjs';
import {validateResearchArtifact,researchBotCaption,recoverResearchDiagnostic} from '../supabase/functions/radin-infographic-export/research.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
import {infographicSource,sourceInfographicPlan} from '../supabase/functions/radin-infographic-export/infographic.mjs';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-infographic-export/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,''));
const id='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
function fixture({cached=false,diagnosticCached=false,imageFailOnce=false,blockedCached=false,sourceName=null}={}){
 let handler;const calls=[],uploads=[],usage=[];const item={source_name:sourceName,updated_at:'2026-11-28T00:00:00Z',id,title:'نشست همکاری اقتصادی',original_summary:'در نشست امروز افزایش همکاری اقتصادی بررسی شد. به گفته سخنگوی وزارت، تصمیم نهایی هنوز گرفته نشده است.',telegram_chat_id:123};
 const research={points:[{text:'زمینه: استارلینک شبکه‌ای ماهواره‌ای برای ارائه خدمات اینترنت است.',source_urls:['https://www.starlink.com/technology']},{text:'زمینه: شرکت اسپیس‌ایکس توسعه‌دهنده شبکه استارلینک است.',source_urls:['https://www.reuters.com/technology/example']}],sources:[{url:'https://www.starlink.com/technology',title:'Starlink'},{url:'https://www.reuters.com/technology/example',title:'Reuters'}]};
 let savedResearch=cached?research:null;if(blockedCached)savedResearch={points:[{text:'زمینه: رادیو فردا گزارش داد که این رویداد در سال گذشته برگزار شد.',source_urls:['https://radiofarda.com/a/news']},research.points[1]],sources:[{url:'https://radiofarda.com/a/news',title:'رادیو فردا'},research.sources[1]]};let imageAttempts=0;const cacheWrites=[];
 const diagnostic=JSON.parse(readFileSync(new URL('./fixtures/infographic-research-provider.json',import.meta.url),'utf8'));
 const db={from:table=>({select(){return this},eq(){return this},gte(){return this},in(){return this},order(){return this},limit(){return this},maybeSingle:async()=>({data:table==='news_items'?item:table==='infographic_research_cache'?(savedResearch?{research:savedResearch}:null):diagnosticCached?{raw_usage:{research_debug:diagnostic},created_at:'2026-11-28T22:16:39Z'}:null}),upsert:async row=>{assert.equal(table,'infographic_research_cache');cacheWrites.push(row);savedResearch=row.research;return {}},insert:async row=>{usage.push(row);return {}}}),storage:{from:()=>({download:async path=>{assert.ok(!path.endsWith('.json'),'Image-only bucket must not be used for JSON manifests');return {data:cached?new Blob([new Uint8Array(2000)]):null}},upload:async(path,bytes,options)=>{assert.equal(options.contentType,'image/jpeg','Production bucket rejects JSON uploads');uploads.push({path,bytes});return {}},getPublicUrl:path=>({data:{publicUrl:'https://project.example/storage/v1/object/public/radin-graphics/'+path}})})}};
 const fail=()=>{throw Error('Unexpected AI request')};
 const jpeg=new Uint8Array(1500);jpeg.set([255,216,255]);
 vm.runInNewContext(source,{watermarkAsset:async(_id,url)=>url,Deno:{env:{get:k=>({SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server',TELEGRAM_WEBHOOK_SECRET:'secret',GEMINI_API_KEY:'mock',OPENAI_API_KEY:'mock'})[k]},serve:fn=>handler=fn},createClient:()=>db,crypto,TextEncoder,Response,Uint8Array,atob,console,NEWS_SOURCE_POLICY_VERSION,blockedNewsSource,infographicSource,sourceInfographicPlan,validateResearchArtifact,researchBotCaption,recoverResearchDiagnostic,researchInfographic:async()=>{calls.push('research');return research},loadTrialBrand:async()=>null,budgetedAiFetch:fail,extractInfographicPlan:async()=>{calls.push('plan');return {points:['در نشست امروز افزایش همکاری اقتصادی بررسی شد.','به گفته سخنگوی وزارت، تصمیم نهایی هنوز گرفته نشده است.']}},generateInfographic:async()=>{calls.push('image');assert.ok(savedResearch,'Verified research must be persisted before generating the image');imageAttempts++;if(imageFailOnce&&imageAttempts===1)throw Error('timeout');return Buffer.from(jpeg).toString('base64')}});
 return {calls,uploads,cacheWrites,invoke:(secret='secret',body={id})=>handler(new Request('https://project.example/info',{method:'POST',headers:{'x-radin-telegram-secret':secret},body:JSON.stringify(body)}))};
}
test('infographic API denies unsigned requests and malformed item IDs before model calls',async()=>{
 const f=fixture();assert.equal((await f.invoke('wrong')).status,401);assert.equal((await f.invoke('secret',{id:'bad'})).status,400);assert.deepEqual(f.calls,[]);
});
test('cached infographic avoids all model calls',async()=>{
 const f=fixture({cached:true});const response=await f.invoke();assert.equal(response.status,200);const result=await response.json();assert.equal(result.cached,true);assert.ok(result.infographic_url.includes('/infographics/'));assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);
});
test('legacy endpoint requires a stage consent ticket instead of automatic paid work: generation needs only forwarded text and stores a separate graphic without publishing or replacing news',async()=>{const f=fixture({});const response=await f.invoke();assert.equal(response.status,409);assert.equal((await response.json()).code,'explicit_stage_consent_required');assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);assert.equal(f.cacheWrites.length,0);
});

test('legacy endpoint requires a stage consent ticket instead of automatic paid work: retry of the actual failed research reuses both provider citations without another web API request',async()=>{const f=fixture({diagnosticCached:true});const response=await f.invoke();assert.equal(response.status,409);assert.equal((await response.json()).code,'explicit_stage_consent_required');assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);assert.equal(f.cacheWrites.length,0);
});

test('legacy endpoint requires a stage consent ticket instead of automatic paid work: research survives a rendering failure and retry does not repeat the paid web search',async()=>{const f=fixture({imageFailOnce:true});const response=await f.invoke();assert.equal(response.status,409);assert.equal((await response.json()).code,'explicit_stage_consent_required');assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);assert.equal(f.cacheWrites.length,0);
});

test('legacy endpoint requires a stage consent ticket instead of automatic paid work: a previously cached prohibited source is not returned as a ready graphic',async()=>{const f=fixture({cached:true,blockedCached:true});const response=await f.invoke();assert.equal(response.status,409);assert.equal((await response.json()).code,'explicit_stage_consent_required');assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);assert.equal(f.cacheWrites.length,0);
});

test('a forward explicitly attributed to a forbidden outlet is rejected before research or rendering',async()=>{
 const f=fixture({sourceName:'Radio Farda'});assert.equal((await f.invoke()).status,409);assert.deepEqual(f.calls,[]);assert.equal(f.uploads.length,0);
});
