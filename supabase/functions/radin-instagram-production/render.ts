import {requiresForeignSourceArtwork} from './foreign-source-artwork-gate.mjs';
import {renderSavedForeign,confirmSavedForeignAssets,FOREIGN_PREVIEW_VERSION,captionForForeign} from './foreign-reference-bridge.mjs';
import {attachPosterPreview,confirmPosterPreview,posterPreviewPacket} from './poster-preview-package.mjs';
import {referenceReleaseDecision} from './reference-release-gate.mjs';
import {renderCheckedOutput} from './output-gate.mjs';
import {preflightEditorialPoster} from './editorial-preflight.mjs';
import {repairGraphicRebuild} from './graphic-rebuild.mjs';
import {hasGraphicRebuild} from './graphic-rebuild.mjs';
import {Resvg,initWasm} from 'npm:@resvg/resvg-wasm@2.6.2';
import {buildReproductionPoster} from './core.mjs';
import {POSTER_RENDER_VERSION} from './reference-poster.mjs';
import {posterRenderImage} from './render-input.mjs';
import {renderablePosterImage} from './image-codec.ts';
import {renderReferenceForJob} from './reference-output-router.mjs';
import {RADIN_INFOGRAPHIC_LOGO_BASE64} from '../radin-infographic-studio/radin-logo.mjs';
import europeReferenceAtlas from './ref-data/europe-50m-reference.json' with {type:'json'};
let assets:Promise<Uint8Array[]>|null=null,wasmReady:Promise<void>|null=null;
async function fonts(){
 assets??=(async()=>{
  wasmReady??=(async()=>{const wasm=await fetch('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm',{signal:AbortSignal.timeout(15000)});if(!wasm.ok)throw Error('poster_renderer_unavailable');await initWasm(await wasm.arrayBuffer());})().catch(e=>{wasmReady=null;throw e;});await wasmReady;
  return Promise.all(['Black'].map(async weight=>{const r=await fetch('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-'+weight+'.ttf',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('poster_font_unavailable');return new Uint8Array(await r.arrayBuffer());}));
 })().catch(e=>{assets=null;throw e;});return assets;
}
let referenceFonts:Promise<Uint8Array[]>|null=null;
function referenceMapFonts(base:Uint8Array[]){
 referenceFonts??=Promise.all(['Medium','Bold'].map(async weight=>{const r=await fetch('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-'+weight+'.ttf',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('poster_font_unavailable');return new Uint8Array(await r.arrayBuffer());})).then(x=>[...x,...base]).catch(e=>{referenceFonts=null;throw e;});
 return referenceFonts;
}
export async function executePosterRender({db,job,botToken}:{db:any,job:any,botToken:string}){
 const outputs=[...(job.outputs||[])];let sending=false;
 // A partly rendered album retains its first slide’s layout until completion.
 const existingVersion=outputs[0]?.render_version,legacy=existingVersion==='reference-gold-v3',previousLayout=existingVersion==='reference-gold-v4',headerLayout=existingVersion==='reference-gold-v5',renderVersion=legacy||previousLayout||headerLayout?existingVersion:POSTER_RENDER_VERSION;
 const phase=async value=>{const r=await db.from('instagram_poster_jobs').update({render_phase:value,render_index:outputs.length,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(r.error||!r.data)throw Error('poster_render_checkpoint_uncertain');};
 try{
  await phase('preparing');const fontBuffers=await fonts();
  // One raster per edge request keeps a carousel inside the per-request CPU budget.
  for(let i=outputs.length,end=Math.min(outputs.length+1,job.copy.posters.length);i<end;i++){
   if(job.provider_receipt?.foreign_layout_package)await confirmSavedForeignAssets(job);
   const original=job.copy.posters[i],reference=renderSavedForeign(job)??renderReferenceForJob({job,poster:original,atlas:europeReferenceAtlas,logoData:'data:image/png;base64,'+RADIN_INFOGRAPHIC_LOGO_BASE64});
   const visualDecision=reference?.version===FOREIGN_PREVIEW_VERSION?{mode:'reviewed-reference'}:referenceReleaseDecision(job,reference);
   if(visualDecision.mode==='review')throw Error(visualDecision.reason);
   let svg=reference?.svg;
   if(visualDecision.mode==='plain'){
    if(requiresForeignSourceArtwork(job))throw Error('reference_visual_rebuild_needs_review');
    const slides=job.copy.slides,guarded=!outputs.length&&job.output_count===1?preflightEditorialPoster(original,slides,job.input_snapshot?.caption):original,poster=guarded===original?original:repairGraphicRebuild(guarded,slides?.[original.source_index-1],slides),imageData=!legacy&&(poster.photo_usable===false||hasGraphicRebuild(poster))?'':await renderablePosterImage(await posterRenderImage(db,job,poster.source_index-1,{botToken})),rendered=renderCheckedOutput({poster,count:job.output_count,make:(checked:any)=>buildReproductionPoster({poster:checked,imageData:checked.photo_usable===false?'':imageData,index:i+1,count:job.output_count,context:job.input_snapshot,legacy,previousLayout,headerLayout})});
    svg=rendered;
   }
   const outputVersion=reference?.version||renderVersion,outputFonts=reference?await referenceMapFonts(fontBuffers):fontBuffers;
   await phase('rasterizing');const png=new Resvg(svg,{fitTo:{mode:'width',value:reference?1080:864},font:{fontBuffers:outputFonts,defaultFontFamily:'Vazirmatn',loadSystemFonts:false},languages:['fa','en']}).render().asPng();
   await phase('storing');const path='instagram-posters/'+job.item_id+'/'+job.id+'/'+i+'-'+outputVersion+'.png',stored=await db.storage.from('radin-graphics').upload(path,png,{contentType:'image/png',upsert:false});if(stored.error&&String(stored.error.statusCode)!=='409')throw Error('poster_storage_failed');
   const url=db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl;
   const packet=posterPreviewPacket({...job,copy:{...job.copy,caption:captionForForeign(job)}},{index:i,storyReady:outputVersion===FOREIGN_PREVIEW_VERSION});
   const form=new FormData();form.append('chat_id',String(job.actor_id));form.append('photo',new Blob([png],{type:'image/png'}),'poster.png');attachPosterPreview(form,packet);
   await phase('sending');sending=true;const r=await fetch('https://api.telegram.org/bot'+botToken+'/sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(30000)}),sent=await r.json();
   if(!r.ok||!sent.ok)throw Error('poster_preview_receipt_uncertain');
   const confirmed=confirmPosterPreview(sent.result,job.actor_id,packet);
   outputs.push({index:i,type:'photo',...confirmed,url,render_version:outputVersion});
   const saved=await db.from('instagram_poster_jobs').update({outputs,render_phase:'checkpointed',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(saved.error||!saved.data)throw Error('poster_preview_receipt_uncertain');sending=false;
  }
  const done=await db.from('instagram_poster_jobs').update({state:outputs.length===job.output_count?'ready':'review',render_phase:outputs.length===job.output_count?'complete':'checkpointed',copy:{...job.copy,caption:captionForForeign(job)},error_code:null,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(done.error||!done.data)throw Error('poster_receipt_uncertain');
 }catch(e){const code=/^[a-z0-9_]+$/.test(String(e?.message||''))?e.message:'poster_render_failed';await db.from('instagram_poster_jobs').update({state:sending?'unknown':(code==='reference_visual_rebuild_needs_review'||code==='reference_visual_inventory_incomplete'||code==='reference_map_needs_review')?'review':'failed',error_code:code,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering');}
}
