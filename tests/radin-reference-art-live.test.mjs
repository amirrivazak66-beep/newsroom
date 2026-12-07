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
 const db={async rpc(fn){if(fn==="instagram_production_action")return {data:{job:structuredClone(j)}};if(fn==="reserve_ai_budget"){counts.reserve++;return {data:{allowed:true,id:"res",estimate_usd:.10}}}return {data:null}},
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
