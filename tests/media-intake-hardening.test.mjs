import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watermarkMp4Duration,watermarkTelegramFilePath} from '../supabase/functions/_shared/media-watermark.mjs';

const read=p=>readFileSync(new URL('../supabase/'+p,import.meta.url),'utf8');
const readDeploy=slug=>read('deployments/current/'+slug+'/index.ts');
const codeBlock=(s,start,end)=>{let a=s.indexOf(start),b=s.indexOf(end,a+1);assert.ok(a>=0&&b>a);return s.slice(a,b).trim();};
const watermark=readDeploy('radin-media-watermark');
const bundledWatermark=new Function(codeBlock(watermark,'function watermarkMp4Duration','function watermarkMagic')+'\nreturn {watermarkMp4Duration,watermarkTelegramFilePath};')();
function box(name,body){const h=Buffer.alloc(8);h.writeUInt32BE(h.length+body.length);h.write(name,4);return Buffer.concat([h,body]);}
function movie(seconds,v1=false){
 const h=Buffer.alloc(v1?32:20),at=v1?20:12;h[0]=Number(v1);h.writeUInt32BE(1000,at);
 if(v1)h.writeBigUInt64BE(BigInt(seconds*1000),at+4);else h.writeUInt32BE(seconds*1000,at+4);
 return Buffer.concat([box('ftyp',Buffer.from('isom')),box('moov',box('mvhd',h))]);
}
for(const [kind,fn] of [['shared',{watermarkMp4Duration,watermarkTelegramFilePath}],['deployed',bundledWatermark]]){
 test(kind+' reads real movie-header formats and refuses to guess unreadable metadata',()=>{
  assert.equal(fn.watermarkMp4Duration(movie(181)),181);
  assert.equal(fn.watermarkMp4Duration(movie(180,true)),180);
  assert.equal(fn.watermarkMp4Duration(movie(181,true).subarray(0,20)),null);
 });
 test(kind+' distinguishes Telegram file size, transient download, missing file and usable path',()=>{
  assert.throws(()=>fn.watermarkTelegramFilePath(400,{ok:false,description:'Bad Request: file is too big'}),/watermark_telegram_download_limit/);
  assert.throws(()=>fn.watermarkTelegramFilePath(429,{ok:false}),/watermark_telegram_download_busy/);
  assert.throws(()=>fn.watermarkTelegramFilePath(404,{}),/watermark_telegram_file_unavailable/);
  assert.throws(()=>fn.watermarkTelegramFilePath(200,{ok:true,result:{file_path:'../escape'}}),/watermark_source_invalid/);
  assert.equal(fn.watermarkTelegramFilePath(200,{ok:true,result:{file_path:'videos/file.mp4',file_size:100}}),'videos/file.mp4');
 });
}
test('deployment checks duration before the external upload, not after it has consumed processing',()=>{
 const validate=watermark.indexOf("watermarkMp4Duration(bytes)??0"), external=watermark.indexOf("submitted=true;const asset=await upload");
 assert.ok(validate>0&&external>validate);
});
const mp4=new Uint8Array(movie(54));
for(const [kind,src] of [['shared',read('functions/_shared/instagram-import.mjs')],['deployed',readDeploy('radin-instagram-import')]]){
 const script=codeBlock(src,'function instagramImportAdvice','async function processInstagramImport').replace(/\nexport\s*$/,'');
 test(kind+' continues when Instagram served the video but its optional cover is unavailable',async()=>{
  const trail=[];
  const transform=new Function('instagramCdnUrl','publicSourceFetch','limitedBody','prepareInstagramVideo','fetch',script+'\nreturn {igStoreMedia,instagramMediaStatus,instagramImportAdvice};')(
   s=>s,async(url)=>{trail.push('read:'+url);return url==='cover'?new Response(null,{status:404}):new Response(mp4);},
   async r=>new Uint8Array(await r.arrayBuffer()),async(db,j,m,i,bytes)=>({bytes,audio_status:'present'}),
   async()=>{trail.push('telegram');return Response.json({ok:true,result:{video:{file_id:'test_telegram_file'}}});},
  );
  const db={storage:{from:()=>({upload:async(path)=>{trail.push('store:'+path);return {error:null};}})}};
  const media=await transform.igStoreMedia(db,{actor_id:1,id:'j',post:{media:[{}]}},{type:'video',url:'video',thumbnail:'cover'},0,null,'test',500000);
  assert.equal(media.thumbnail_path,null);
  assert.equal(media.file_id,'test_telegram_file');
  assert.equal(trail.at(-1),'telegram');
  assert.ok(trail.includes('read:cover'));
  assert.equal(transform.instagramMediaStatus(403,false),'instagram_media_link_unavailable');
  assert.equal(transform.instagramMediaStatus(503,false),'instagram_media_download_busy');
  assert.match(transform.instagramImportAdvice('instagram_content_unavailable'),/فایل|خودِ عکس/);
 });
}
test('deployed translation validates all 50 cue ids, turning a missing cue into review rather than shifting text',()=>{
 const s=readDeploy('radin-video-persian');
 const helpers=codeBlock(s,'function validVideoTranslation','async function processVideoPersian');
 const validate=new Function('persianSrt',helpers+'\nreturn indexedVideoTranslation;')(()=>{});
 const cues=Array.from({length:50},(_,i)=>({id:i+1,text:'ترجمهٔ بخش '+(i+1)})).reverse();
 const value={headline_fa:'تیتر نمونهٔ خبر',caption_fa:'کپشن فارسی نمونه برای آزمون',subtitle_cues:cues};
 assert.match(validate(value,Array(50)).lines_fa[0],/بخش 1$/);
 assert.throws(()=>validate({...value,subtitle_cues:cues.slice(1)},Array(50)),/video_translation_invalid/);
});
