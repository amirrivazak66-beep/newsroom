import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
import {posterRenderImage} from '../supabase/functions/radin-instagram-production/render-input.mjs';
import {renderReferenceForJob} from '../supabase/functions/radin-instagram-production/reference-output-router.mjs';
import {referenceReleaseDecision} from '../supabase/functions/radin-instagram-production/reference-release-gate.mjs';
import {RADIN_INFOGRAPHIC_LOGO_BASE64} from '../supabase/functions/radin-infographic-studio/radin-logo.mjs';
const id='10000000-0000-4000-8000-000000000001';
test('render input reuses Telegram JPEG conversion and never downloads the original WebP',async()=>{
 const image=Buffer.alloc(24);image[0]=137;image[1]=80;image.writeUInt32BE(1440,16);image.writeUInt32BE(1798,20);const calls=[];
 const result=await posterRenderImage({storage:()=>assert.fail('no original storage decoding')},{actor_id:123,input_snapshot:{media:[{type:'photo',file_id:'telegram_photo_original',storage_path:'ig/123/'+id+'/0.webp'}]}},0,{botToken:'test',fetcher:async(url,options)=>{calls.push(url);return url.endsWith('/getFile')?new Response(JSON.stringify({ok:true,result:{file_path:'photos/file_1.png',file_size:24}})):new Response(image);}});
 assert.ok(result.startsWith('data:image/png;'));assert.equal(calls.length,2);assert.ok(calls.every(url=>url.startsWith('https://api.telegram.org/')));
 await assert.rejects(posterRenderImage({}, {input_snapshot:{media:[{type:'photo',file_id:'bad/url'}]}},0,{botToken:'test',fetcher:()=>assert.fail('no network')}),/source_invalid/);
});
test('one raster per invocation checkpoints private receipts; a carousel continues without AI or duplicate photos',async()=>{
 const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-instagram-production/render.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,''));const patches=[],sent=[];let rasters=0,mediaReads=0,ambiguous=false;
 const db={from:()=>({update(p){patches.push(p);return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:{id}})}),storage:{from:()=>({upload:async()=>({}),getPublicUrl:()=>({data:{publicUrl:'https://test/poster.png'}})})}};
 const context={
  POSTER_RENDER_VERSION:'reference-gold-v3',
  renderReferenceForJob,referenceReleaseDecision,RADIN_INFOGRAPHIC_LOGO_BASE64,europeReferenceAtlas:null,
  Resvg:class{render(){rasters++;return {asPng:()=>new Uint8Array([137,80,78,71])}}},
  initWasm:async()=>{},buildReproductionPoster:()=>'<svg/>',posterRenderImage:async()=>{mediaReads++;return 'jpeg'},
  hasGraphicRebuild:p=>p.graphic?.kind==='table',preflightEditorialPoster:p=>p,repairGraphicRebuild:p=>p,
  renderCheckedOutput:({poster,make})=>make(poster),renderablePosterImage:async v=>v,
  Uint8Array,Blob,FormData,AbortSignal,Date,console,
  fetch:async(url,options)=>{
   if(url.includes('unpkg.com'))return new Response(new Uint8Array([1,2,3]));
   assert.equal(url,'https://api.telegram.org/bottest/sendPhoto');
   sent.push(options.body);
   if(ambiguous)throw Error('network_uncertain');
   return new Response(JSON.stringify({ok:true,result:{message_id:sent.length,photo:[{file_id:'generated_file_'+sent.length}]}}));
  },
 };
 vm.runInNewContext(source,context);
 const slides=[1,2].map(index=>({index,text:'',unreadable:false,visual_kind:'photo'}));
 const job={id,item_id:id,actor_id:123,output_count:2,input_snapshot:{media:slides.map(()=>({type:'photo'}))},
  copy:{slides,posters:[{source_index:1},{source_index:2}]},outputs:[]};
 await context.executePosterRender({db,job,botToken:'test'});
 assert.equal(rasters,1,patches.at(-1).error_code);assert.equal(sent.length,1);assert.equal(patches.at(-1).state,'review');assert.equal(patches.at(-1).render_phase,'checkpointed');
 const outputs=patches.find(p=>p.outputs)?.outputs;await context.executePosterRender({db,job:{...job,outputs},botToken:'test'});assert.equal(rasters,2);assert.equal(sent.length,2);assert.equal(patches.at(-1).state,'ready');

 const singlePosterJob={...job,output_count:1};
 const earlierMediaReads=mediaReads;
 await context.executePosterRender({db,job:{...singlePosterJob,copy:{slides,posters:[{source_index:1,graphic:{kind:'table'}}]}},botToken:'test'});
 assert.equal(patches.at(-1).state,'review');
 assert.equal(patches.at(-1).error_code,'reference_visual_rebuild_needs_review');
 assert.equal(rasters,2);assert.equal(sent.length,2);assert.equal(mediaReads,earlierMediaReads);

 await context.executePosterRender({db,job:{...singlePosterJob,copy:{slides,posters:[{source_index:1,photo_usable:false}]}},botToken:'test'});
 assert.equal(mediaReads,earlierMediaReads);
 assert.equal(patches.at(-1).state,'ready');

 ambiguous=true;
 const beforeAmbiguousSend=patches.length;
 await context.executePosterRender({db,job:{...singlePosterJob,copy:{slides,posters:[{source_index:1}]}},botToken:'test'});
 assert.equal(patches.at(-1).state,'unknown');
 assert.ok(patches.slice(beforeAmbiguousSend).some(p=>p.render_phase==='sending'));
});
