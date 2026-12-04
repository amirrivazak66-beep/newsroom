import * as geometry from '../supabase/functions/_shared/mp4-video-geometry.mjs';
import * as layout from '../supabase/functions/_shared/video-layout.mjs';
import {cleanSubtitleVideo} from '../supabase/functions/_shared/subtitle-layout-source.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as policy from '../supabase/functions/_shared/generated-image-policy.mjs';
import * as helpers from '../supabase/functions/_shared/media-watermark.mjs';
const source=readFileSync(new URL('../supabase/functions/radin-media-watermark/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
async function run({authorized=true,staff=true,state='ready',changed=false,published=false,itemOverride={},requestBody={}}={}){
 const updates=[],queries=[];let handler,net=0;
 const base='https://test.supabase.co',item={id:'11111111-1111-4111-8111-111111111111',telegram_chat_id:staff?'269401462':'99',published,review_status:'pending',graphic_image_url:base+'/storage/v1/object/public/radin-graphics/news/poster.png',video_file_id:null,editorial_revision:7,...itemOverride};
 const db={rpc:async()=>({data:false}),from(table){const filters=[];let mutation=null;const b={select(){return b},eq(k,v){filters.push([k,v]);return b},neq(k,v){filters.push([k,'!=',v]);return b},not(k,op,v){filters.push([k,'not '+op,v]);return b},gte(){return b},update(v){mutation=v;updates.push({table,v,filters});return b},maybeSingle(){return b},then(resolve){queries.push(table);return Promise.resolve(table==='news_items'?{data:mutation?(changed?null:{id:item.id}):item}:table==='telegram_assistants'?{data:[]}:table==='media_watermark_jobs'?{data:filters.some(([k])=>k==='source_hash')?{state,result:{url:base+'/storage/v1/object/public/radin-graphics/watermark/result.png'}}:[],count:1}:{data:null}).then(resolve)}};return b}};
 const env={SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'serverkey',TELEGRAM_WEBHOOK_SECRET:'webhooksecret',BOT_TOKEN:'bottoken',CLOUDINARY_CLOUD_NAME:'cloud',CLOUDINARY_API_KEY:'123456789',CLOUDINARY_API_SECRET:'cloudsecret'};
 vm.runInNewContext(stripTypeScriptTypes(source),{...geometry,...helpers,...policy,...layout,cleanSubtitleVideo,createClient:()=>db,Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},Response,Request,FormData,Blob,TextEncoder,Uint8Array,crypto,btoa,atob,AbortSignal,fetch:()=>{net++;throw Error('unexpected network')},console});
 const response=await handler(new Request('https://test/function',{method:'POST',headers:authorized?{authorization:'Bearer serverkey','x-radin-telegram-secret':'webhooksecret'}:{},body:JSON.stringify({item_id:item.id,...requestBody})}));return {status:response.status,body:await response.json(),updates,queries,net};
}
test('unauthorized calls cannot inspect jobs or reach provider',async()=>{const r=await run({authorized:false});assert.equal(r.status,401);assert.equal(r.net,0);assert.deepEqual(r.queries,[])});
test('trial/non-staff accounts retain their own brand',async()=>{const r=await run({staff:false});assert.equal(r.body.skipped,'non_staff_brand');assert.equal(r.net,0);assert.equal(r.updates.length,0)});
test('ready transformation reused without upload; media update bound to revision',async()=>{const r=await run();assert.equal(r.body.ok,true);assert.equal(r.body.processed,1);assert.equal(r.net,0);assert.equal(r.updates.length,1);assert.deepEqual(r.updates[0].filters.find(x=>x[0]==='editorial_revision'),['editorial_revision',7]);assert.match(r.updates[0].v.graphic_image_url,/watermark/)});
test('unknown job never silently retries external work or changes story',async()=>{const r=await run({state:'unknown'});assert.equal(r.status,409);assert.equal(r.body.error,'watermark_requires_review');assert.equal(r.net,0);assert.equal(r.updates.length,0)});
test('parallel edit refuses to replace newer version',async()=>{const r=await run({changed:true});assert.equal(r.status,409);assert.equal(r.body.error,'watermark_story_changed')});
test('published item cannot be modified',async()=>{const r=await run({published:true});assert.equal(r.status,409);assert.equal(r.updates.length,0)});

test('Instagram cover stays free of watermark and links to the existing watermarked video',async()=>{const r=await run({itemOverride:{graphic_image_url:'https://test.supabase.co/storage/v1/object/public/radin-graphics/news/11111111-1111-4111-8111-111111111111-economic-123.png',instagram_mode:'original',telegram_generate_graphic:true,instagram_media:[{index:0,type:'video',file_id:'existing_watermarked_video',watermark_version:'radin-v1'}]}});assert.equal(r.body.ok,true);assert.equal(r.net,0);assert.equal(r.updates[0].v.instagram_media[0].file_id,'existing_watermarked_video');assert.equal(r.updates[0].v.instagram_media[0].cover,'https://test.supabase.co/storage/v1/object/public/radin-graphics/news/11111111-1111-4111-8111-111111111111-economic-123.png');assert.equal(r.updates[0].v.graphic_image_url,undefined);});

test('generated economic/creative posters never call Cloudinary or add a watermark',async()=>{for(const style of ['economic-','']){const r=await run({itemOverride:{graphic_image_url:'https://test.supabase.co/storage/v1/object/public/radin-graphics/news/11111111-1111-4111-8111-111111111111-'+style+'123.png',telegram_generate_graphic:true}});assert.equal(r.body.ok,true);assert.equal(r.body.processed,0);assert.equal(r.net,0);assert.equal(r.updates.length,0);}});

test('generated export/publication assets bypass watermarking before any upload',async()=>{const url='https://test.supabase.co/storage/v1/object/public/radin-graphics/news/11111111-1111-4111-8111-111111111111-economic-123.png';const r=await run({requestBody:{asset_url:url}});assert.equal(r.body.url,url);assert.equal(r.body.skipped,'generated_template_no_watermark');assert.equal(r.net,0);assert.equal(r.updates.length,0);});

test('uncertain publication refuses media mutation before provider work',async()=>{const r=await run({itemOverride:{publication_state:'unknown'}});assert.equal(r.status,409);assert.equal(r.body.error,'watermark_publication_locked');assert.equal(r.net,0);assert.equal(r.updates.length,0);});
