import {posterImageGeometry,posterBase64} from './core.mjs';
import {wmBoundedBytes} from '../_shared/media-watermark.mjs';
// Telegram has already converted uploaded photos to bounded JPEGs. Use those
// pixels for rendering, while OCR continues to read the full stored originals.
export async function posterRenderImage(db,job,index,{botToken,fetcher=fetch}){
 const media=job.input_snapshot.media[index];if(!media)throw Error('poster_source_invalid');
 const fileId=media.type==='photo'?media.file_id:media.thumbnail_file_id;
 let bytes;
 if(fileId){
  if(!/^[A-Za-z0-9_-]{10,512}$/.test(fileId))throw Error('poster_source_invalid');
  const info=await fetcher('https://api.telegram.org/bot'+botToken+'/getFile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file_id:fileId}),signal:AbortSignal.timeout(15000)}),file=await info.json(),path=file.result?.file_path;
  if(!info.ok||!file.ok||! /^(?:photos|thumbnails)\/[-A-Za-z0-9_.]+\.(?:jpe?g|png)$/.test(path||'')||Number(file.result.file_size)>4*1024*1024)throw Error('poster_render_source_unavailable');
  bytes=await wmBoundedBytes(await fetcher('https://api.telegram.org/file/bot'+botToken+'/'+path,{redirect:'error',signal:AbortSignal.timeout(15000)}),4*1024*1024);
 }else{
  const path=media.thumbnail_path;if(media.type!=='video'||!/^ig\/[0-9]+\/[a-f0-9-]{36}\/[0-9]+-thumb\.(?:jpg|png|webp)$/.test(path||'')||!path.startsWith('ig/'+job.actor_id+'/'))throw Error('poster_source_path_invalid');
  const r=await db.storage.from('instagram-imports').download(path);if(r.error||!r.data||r.data.size>1024*1024)throw Error('poster_render_source_unavailable');bytes=new Uint8Array(await r.data.arrayBuffer());
 }
 const mime=bytes[0]===255&&bytes[1]===216?'jpeg':bytes[0]===137&&bytes[1]===80?'png':String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'webp':null;
 if(!mime||fileId&&mime==='webp')throw Error('poster_render_source_invalid');
 const data='data:image/'+mime+';base64,'+posterBase64(bytes),size=posterImageGeometry(data);
 if(size.width*size.height>(mime==='webp'?500000:4000000))throw Error('poster_render_source_too_large');
 return data;
}
