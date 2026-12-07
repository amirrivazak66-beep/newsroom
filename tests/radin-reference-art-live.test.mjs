import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOpenAiArtworkQuote,runConfirmedOpenAiArtwork} from '../supabase/functions/radin-instagram-production/openai-reference-image.mjs';
function png(w,h){const b=new Uint8Array(64);b.set([137,80,78,71,13,10,26,10]);new DataView(b.buffer).setUint32(16,w);new DataView(b.buffer).setUint32(20,h);return b;}
const b64=x=>Buffer.from(x).toString('base64');
const app=await readFile(new URL('../supabase/functions/radin-instagram-production/radin-reference-art-live.mjs',import.meta.url),'utf8');
test('bot route quote uses the saved translation and never calls provider before confirmation; one click yields one private pair',async()=>{
 const id="00000000-0000-4000-8000-000000000001";
 let j={id,item_id:"post",actor_id:5,source_revision:1,state:"review",output_count:1,input_snapshot:{media:[{type:"photo"}]},copy:{caption:"کپشن",persian_localization:{slideText:["یک عدد صحیح"]},posters:[{headline:"عنوان فارسی",kicker:"اقتصاد"}]},provider_receipt:{},updated_at:new Date(Date.now()-1000).toISOString(),expires_at:new Date(Date.now()+300000).toISOString()};
 const n={id:"post",telegram_chat_id:5,editorial_revision:1,published:false,scheduled_at:null,publication_state:"idle"};
 const counts={paid:0,delivery:0,reserve:0,book:0};
 const db={storage:{from(){return {async upload(){return {error:null}}}}},async rpc(fn){if(fn==="instagram_production_action")return {data:{job:structuredClone(j)}};if(fn==="reserve_ai_budget"){counts.reserve++;return {data:{allowed:true,id:"res",estimate_usd:.10}}}return {data:null}},
  from(table){let patch=null,req={};const f={select(){return f;},eq(k,v){req[k]=v;return f;},update(p){patch=p;return f;},
    insert(p){assert.equal(table,"ai_usage_events");assert.equal(p.raw_usage._radin_budget_id,"res");counts.book++;return {error:null};},
    async maybeSingle(){if(table==="news_items")return {data:n};if(table==="ai_cost_settings")return {data:{fx_toman:345000}};if(Object.entries(req).some(([k,v])=>j[k]!==v))return {data:null};if(patch)j={...j,...patch};return {data:structuredClone(j)}}
  };return f;}};
 const route=new Function("compositionImages","makeOpenAiArtworkQuote","runConfirmedOpenAiArtwork","loadProductionStoryFonts","posterBase64","RADIN_INFOGRAPHIC_LOGO_BASE64","Resvg","stripEditorialPromo","deliverApprovedArtwork","fetch",app+"\nreturn radinImagePilot;")(
   async()=>["data:image/png;base64,"+b64(png(400,600))],
   makeOpenAiArtworkQuote,runConfirmedOpenAiArtwork,async()=>[],b64,b64(png(1080,100)),
   class {constructor(svg){this.svg=svg}render(){return {asPng:()=>png(1080,this.svg.includes('height="1920"')?1920:1350)}}},
   x=>x,async({job})=>{assert.equal(job.provider_receipt.manual_artwork.delivery_origin,"prompt_image_pilot");counts.delivery++;j.state="ready"},
   async(url,options)=>{counts.paid++;assert.match(JSON.parse(options.body).prompt,/RADIN REFERENCE ARTWORK POLICY/);return new Response(JSON.stringify({data:[{b64_json:b64(png(1024,1536))}],usage:{input_tokens_details:{text_tokens:100,image_tokens:400},output_tokens:500}}));});
 const call=body=>route({db,body:{actor:5,id,...body},apiKey:"mock",botToken:"mock"});
 const quote=await call({action:"ai_art_quote"});
 assert.deepEqual(counts,{paid:0,delivery:0,reserve:0,book:0});
 assert.deepEqual([quote.quote.estimatedToman,quote.quote.authorizedToman],[13800,34500]);
 await assert.rejects(call({action:"ai_art_run",token:"aaaaaaaaaaaa"}),/consent_required/);
 await call({action:"ai_art_run",token:quote.quote.token});
 assert.deepEqual(counts,{paid:1,delivery:1,reserve:1,book:1});
 assert.equal(n.published,false);
 await assert.rejects(call({action:"ai_art_run",token:quote.quote.token}),/review_only/);
 assert.equal(counts.paid,1);
});

async function verify(app, assert){
 const bytes=new Uint8Array([1,2,3]), digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 const q={digest:"a".repeat(64),sourceRevision:1};
 const counts={paid:0,delivery:0,reserve:0,book:0};
 let j={id:"job",item_id:"item",actor_id:5,source_revision:1,state:"review",output_count:1,input_snapshot:{media:[{type:"photo"}]},copy:{caption:"کپشن",persian_localization:{slideText:["خبر"]}},provider_receipt:{radin_image_pilot:{phase:"quote",quote:q}},updated_at:new Date().toISOString()};
 const n={published:false,editorial_revision:1,telegram_chat_id:5,publication_state:"idle"};
 let assets={},breakPoster=true;
 const db={storage:{from(bucket){assert(bucket==="instagram-imports");return {upload(path,blob){assets[path]=new Blob([blob]);return {}},download(path){return {data:assets[path]}}}}},async rpc(fn){if(fn==="instagram_production_action")return {data:{job:{...j,updated_at:j.updated_at.replace("Z","+00:00")}}};if(fn==="reserve_ai_budget"){counts.reserve++;return {data:{allowed:true,id:"res",estimate_usd:.10}}}return {}},
 from(table){let patch,req={};const f={select(){return f},eq(k,v){req[k]=v;return f},update(p){patch=p;return f},insert(){counts.book++;return {}},maybeSingle(){if(table==="news_items")return {data:n};if(Object.keys(req).some(k=>k==="updated_at"?Date.parse(req[k])!==Date.parse(j[k]):req[k]!==j[k]))return {data:null};if(patch)j={...j,...patch};return {data:j}}};return f;}};
 const route=new Function("crypto","compositionImages","runConfirmedOpenAiArtwork","loadProductionStoryFonts","posterBase64","RADIN_INFOGRAPHIC_LOGO_BASE64","Resvg","stripEditorialPromo","deliverApprovedArtwork",app+"\nreturn radinImagePilot;")(
   crypto,async()=>[],async ({claim})=>{assert(await claim({sourceRevision:1,reserveUsd:.10}));counts.paid++;return {digest,png:bytes,usage:{input_tokens_details:{text_tokens:100,image_tokens:400},output_tokens:500}}},
   async()=>[],()=>"", "",class{constructor(svg){this.svg=svg}render(){if(breakPoster||this.svg.includes('height="1920"'))throw Error("render_broken");return {asPng:()=>bytes}}},s=>s,
   async ({job})=>{counts.delivery++;assert(job.provider_receipt.manual_artwork.telegram_only===true);assert(!job.provider_receipt.manual_artwork.instagram_story);j.state="ready"});
 const call=(action,token)=>route({db,body:{actor:5,id:"job",action,token},apiKey:"mock",botToken:"mock"});
 try{await call("ai_art_run","a".repeat(12));throw Error("expected_error")}catch(e){assert(e.message==="render_broken");}
 assert(j.provider_receipt.radin_image_pilot.model_asset_sha256===digest);assert(counts.reserve===1&&counts.book===1&&counts.delivery===0);
 const resume=await call("ai_art_quote");assert(resume.resume.token==="a".repeat(12));
 breakPoster=false;const result=await call("ai_art_run",resume.resume.token);
 assert(result.delivered===true&&result.story_ready===false&&result.publication===false);
 assert(counts.paid===1&&counts.reserve===1&&counts.book===1&&counts.delivery===1);
}

test("retains the paid image after rendering failure and resumes without paying; story cannot block poster",()=>verify(app,assert.ok));
