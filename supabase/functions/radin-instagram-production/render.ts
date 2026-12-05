import {Resvg,initWasm} from 'npm:@resvg/resvg-wasm@2.6.2';
import {buildReproductionPoster,compositionImages} from './core.mjs';
import {renderablePosterImage} from './image-codec.ts';
let assets:Promise<Uint8Array[]>|null=null,wasmReady:Promise<void>|null=null;
async function fonts(){
 assets??=(async()=>{
  wasmReady??=(async()=>{const wasm=await fetch('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm',{signal:AbortSignal.timeout(15000)});if(!wasm.ok)throw Error('poster_renderer_unavailable');await initWasm(await wasm.arrayBuffer());})().catch(e=>{wasmReady=null;throw e;});await wasmReady;
  return Promise.all(['Regular','Bold'].map(async weight=>{const r=await fetch('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-'+weight+'.ttf',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('poster_font_unavailable');return new Uint8Array(await r.arrayBuffer());}));
 })().catch(e=>{assets=null;throw e;});return assets;
}
export async function executePosterRender({db,job,botToken}:{db:any,job:any,botToken:string}){
 const outputs=[...(job.outputs||[])],deadline=Date.now()+70000;let sending=false;
 try{
  const fontBuffers=await fonts(),images=await compositionImages(db,job);
  for(let i=outputs.length;i<job.copy.posters.length;i++){
   if(Date.now()>deadline){await db.from('instagram_poster_jobs').update({state:'review',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering');return;}
   const poster=job.copy.posters[i],imageData=await renderablePosterImage(images[poster.source_index-1]),svg=buildReproductionPoster({poster,imageData,index:i+1,count:job.output_count});
   const png=new Resvg(svg,{font:{fontBuffers,defaultFontFamily:'Vazirmatn',loadSystemFonts:false},languages:['fa','en']}).render().asPng();
   const path='instagram-posters/'+job.item_id+'/'+job.id+'/'+i+'.png',stored=await db.storage.from('radin-graphics').upload(path,png,{contentType:'image/png',upsert:false});if(stored.error&&String(stored.error.statusCode)!=='409')throw Error('poster_storage_failed');
   const url=db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl;
   const form=new FormData();form.append('chat_id',String(job.actor_id));form.append('photo',new Blob([png],{type:'image/png'}),'poster.png');form.append('caption','🎨 بازتولید پوستر — اسلاید '+(i+1)+' از '+job.output_count+'\nپیش‌نمایش خصوصی؛ منتشر نشده است.');
   sending=true;const r=await fetch('https://api.telegram.org/bot'+botToken+'/sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(30000)}),sent=await r.json();
   if(!r.ok||!sent.ok||!sent.result?.photo?.at(-1)?.file_id)throw Error('poster_preview_receipt_uncertain');
   outputs.push({index:i,type:'photo',file_id:sent.result.photo.at(-1).file_id,url,preview_id:sent.result.message_id});
   const saved=await db.from('instagram_poster_jobs').update({outputs,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(saved.error||!saved.data)throw Error('poster_preview_receipt_uncertain');sending=false;
  }
  const done=await db.from('instagram_poster_jobs').update({state:'ready',error_code:null,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(done.error||!done.data)throw Error('poster_receipt_uncertain');
 }catch(e){const code=/^[a-z0-9_]+$/.test(String(e?.message||''))?e.message:'poster_render_failed';await db.from('instagram_poster_jobs').update({state:sending?'unknown':'failed',error_code:code,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering');}
}
