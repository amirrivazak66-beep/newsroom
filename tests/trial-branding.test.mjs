import {test} from 'node:test';import assert from 'node:assert/strict';
import {trialBrandColor,trialBrandTag,trialLogoType,loadTrialBrand,handleTrialBrandSetup,buildTrialBrandSvg} from '../supabase/functions/_shared/trial-branding.mjs';
import {generateCreativeCover} from '../supabase/functions/radin-instagram-export/story-art.mjs';
const logo=new Uint8Array(100);logo.set([137,80,78,71,13,10,26,10]);
const data='data:image/png;base64,'+Buffer.from(logo).toString('base64');
const brand={telegram_user_id:200,step:'ready',logo_path:'telegram/200/logo.png',primary_color:'#00BB77',channel_tag:'@ExampleChannel',logoData:data};
test('brand values allow only literal colors, valid tags and raster logos',()=>{
 assert.equal(trialBrandColor('#1c39bb'),'#1C39BB');assert.equal(trialBrandColor('url(https://evil)'),null);assert.equal(trialBrandTag('@ExampleChannel'),'@ExampleChannel');assert.equal(trialBrandTag('@name<script>'),null);
 assert.equal(trialLogoType(logo).mime,'image/png');assert.equal(trialLogoType(new TextEncoder().encode('<svg>'+'.'.repeat(100))),null);assert.equal(trialLogoType(new Uint8Array(1048577)),null);
});
function profileDb(profile=brand){const queries=[],download=[];let state=profile;const db={from(table){const filters=[];const q={select:()=>q,eq:(...args)=>{filters.push(args);return q},maybeSingle:async()=>{queries.push({table,filters});return {data:table==='telegram_trial_accounts'?{telegram_user_id:200,phone_verified_at:'2026-11-29'}:table==='telegram_assistants'?null:state,error:null}},upsert:async row=>{state={...state,...row};return {error:null}}};return q},storage:{from:bucket=>({download:async path=>{download.push({bucket,path});return {data:new Blob([logo])}}})}};return {db,queries,download,state:()=>state};}
test('load binds profile and private logo path to the originating account, never falls back to Radin',async()=>{
 const f=profileDb();const result=await loadTrialBrand(f.db,200);assert.equal(result.channel_tag,brand.channel_tag);assert.deepEqual(f.download,[{bucket:'telegram-brand-assets',path:'telegram/200/logo.png'}]);assert.ok(f.queries.find(q=>q.table==='telegram_brand_profiles').filters.some(([k,v])=>k==='telegram_user_id'&&v===200));
 const other=profileDb({...brand,logo_path:'telegram/999/logo.png'});await assert.rejects(loadTrialBrand(other.db,200),/setup_required/);assert.equal(other.download.length,0);
 await assert.rejects(loadTrialBrand(profileDb(null).db,200),/setup_required/);
 assert.equal(await loadTrialBrand(f.db,200,['200']),null);
});
test('onboarding saves each account color and channel, rejects malformed inputs',async()=>{
 const f=profileDb({...brand,step:'color'}),sent=[];const run=text=>handleTrialBrandSetup({db:f.db,userId:'200',botToken:'mock',message:{text,chat:{id:200,type:'private'}},telegram:async(method,body)=>sent.push(body)});
 await run('red');assert.equal(f.state().step,'color');await run('#0022EE');assert.equal(f.state().primary_color,'#0022EE');assert.equal(f.state().step,'channel');await run('@CustomerNews');assert.equal(f.state().step,'ready');assert.equal(f.state().channel_tag,'@CustomerNews');assert.equal(await run('خبر جدید'),false);await run('/brand');assert.equal(f.state().step,'logo');assert.ok(sent.every(x=>x.chat_id===200));
});
test('custom poster and reel are independent of Radin brand and include complete text',()=>{
 for(const height of [1350,1920]){const svg=buildTrialBrandSvg({brand,imageData:data,title:'تیتر کامل خبر برای برند اختصاصی',summary:'این خبر در نشست امروز بررسی شد.',height});assert.match(svg,new RegExp('height="'+height+'"'));assert.match(svg,/#00BB77/);assert.match(svg,/@ExampleChannel/);assert.doesNotMatch(svg,/radin|رادین|khabarradin/i);assert.match(svg,/تیتر کامل/);if(height===1920)assert.match(svg,/این خبر در نشست امروز بررسی شد/);}
 assert.throws(()=>buildTrialBrandSvg({brand,imageData:'https://evil',title:'test'}),/invalid/);
});
test('creative AI receives only the customer signature and color instead of Radin defaults',async()=>{
 let prompt;await generateCreativeCover({brand,title:'خبر',summary:'خلاصه کامل خبر.',imageData:data,apiKey:'mock',request:async(url,options)=>{prompt=JSON.parse(options.body).prompt;return new Response(JSON.stringify({data:[{b64_json:'a'.repeat(1400)}]}));}});
 assert.match(prompt,/@ExampleChannel/);assert.match(prompt,/#00BB77/);assert.doesNotMatch(prompt,/@RadinNews|#0047BB|#D6AA4B/);
});
test('logo intake stores files under the signed user namespace and never accepts another chat',async()=>{
 const f=profileDb({...brand,step:'logo'}),uploads=[],sent=[];
 f.db.storage.from=bucket=>({upload:async(path,bytes,options)=>{uploads.push({bucket,path,bytes,options});return {error:null}}});
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response(logo,{headers:{'content-type':'image/png'}});
 try{
  const telegram=async(method,body)=>{sent.push(body);return {response:{ok:true},result:{ok:true,result:{file_path:'documents/file_1.png'}}}};
  const input={db:f.db,telegram,userId:'200',botToken:'mock',message:{document:{file_id:'logo-file',file_size:100},chat:{id:200,type:'private'}}};
  await handleTrialBrandSetup(input);assert.equal(f.state().step,'color');assert.equal(uploads[0].bucket,'telegram-brand-assets');assert.match(uploads[0].path,/^telegram\/200\/[a-f0-9-]+\.png$/);assert.equal(uploads[0].options.upsert,false);
  assert.equal(await handleTrialBrandSetup({...input,message:{...input.message,chat:{id:999,type:'private'}}}),false);assert.equal(uploads.length,1);
 }finally{globalThis.fetch=original;}
});
