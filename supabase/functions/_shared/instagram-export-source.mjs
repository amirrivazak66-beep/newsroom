import {wmBoundedBytes} from './media-watermark.mjs';
export async function instagramExportSource(db,item,projectUrl,{fetcher=fetch}={}){
 if(item.instagram_import_id){
  const r=await db.from('instagram_import_jobs').select('id,actor_id,item_id,media').eq('id',item.instagram_import_id).eq('item_id',item.id).eq('actor_id',item.telegram_chat_id).maybeSingle(),job=r.data;if(r.error||!job)throw Error('instagram_source_unavailable');
  const m=job.media?.[Number(item.instagram_selected_index)||0]||job.media?.[0],path=m?.type==='photo'?m.storage_path:m?.thumbnail_path;
  if(!path||!path.startsWith('ig/'+job.actor_id+'/'+job.id+'/')||!/^ig\/[0-9]+\/[a-f0-9-]{36}\/[0-9]+(?:-thumb)?\.(?:jpg|png|webp)$/.test(path))throw Error('instagram_source_path_invalid');
  const file=await db.storage.from('instagram-imports').download(path);if(file.error||!file.data||file.data.size>20*1024*1024)throw Error('instagram_source_unavailable');return {bytes:new Uint8Array(await file.data.arrayBuffer()),type:file.data.type||'image/jpeg'};
 }
 const candidates=[item.original_image_url,item.image_url,item.graphic_image_url];let url;
 for(const value of candidates){try{const u=new URL(String(value));if(u.protocol==='https:'&&u.origin===new URL(projectUrl).origin&&u.pathname.startsWith('/storage/v1/object/public/radin-graphics/')&&!u.username&&!u.password){url=u;break;}}catch{}}
 if(!url)throw Error('تصویر معتبر خبر در دسترس نیست.');const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(20000)}),type=(response.headers.get('content-type')||'').split(';')[0];if(!['image/png','image/jpeg','image/webp'].includes(type))throw Error('instagram_image_type_invalid');return {bytes:await wmBoundedBytes(response,20*1024*1024),type};
}
