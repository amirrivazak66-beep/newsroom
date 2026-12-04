const reply=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}});
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export async function handleStudioAssetRepair(req,{db,base,brandImage}){
 const secret=req.headers.get('x-radin-cron-secret');if(!secret)return reply({error:'Unauthorized'},401);
 const auth=await db.rpc('verify_radin_cron_secret',{candidate:secret});if(auth.error||auth.data!==true)return reply({error:'Unauthorized'},401);
 let body;try{const raw=await req.text();if(raw.length>3000000)return reply({error:'request_too_large'},413);body=JSON.parse(raw);}catch{return reply({error:'invalid_json'},400);}
 if(!['install_reviewed_asset','brand_existing_asset'].includes(body.action)||!/^[a-f0-9-]{36}$/i.test(body.job_id||'')||body.action==='install_reviewed_asset'&&(typeof body.jpeg_base64!=='string'||body.jpeg_base64.length>2800000||!/^[-A-Za-z0-9+/=]+$/.test(body.jpeg_base64)))return reply({error:'invalid_asset_request'},400);
 const loaded=await db.from('infographic_studio_jobs').select('*').eq('id',body.job_id).maybeSingle(),job=loaded.data;
 if(loaded.error||!job||job.state!=='ready'||job.fingerprint!==body.fingerprint||job.output_url!==body.expected_url)return reply({error:'asset_source_changed'},409);
 const source=await db.rpc('infographic_studio_source',{p_actor:job.actor_id,p_id:job.source_id,p_kind:job.source_kind});if(source.error||JSON.stringify(stable(source.data))!==JSON.stringify(stable(job.input_snapshot)))return reply({error:'source_changed'},409);
 let bytes;
 if(body.action==='brand_existing_asset'){
  const prefix='/storage/v1/object/public/radin-graphics/',current=new URL(job.output_url),path=current.pathname.startsWith(prefix)?current.pathname.slice(prefix.length):'';
  if(current.origin!==new URL(base).origin||!new RegExp('^infographics/'+job.item_id+'-[a-f0-9]{32}\\.jpg$','i').test(path)||!brandImage)return reply({error:'invalid_image_path'},400);
  const downloaded=await db.storage.from('radin-graphics').download(path);if(downloaded.error||!downloaded.data||downloaded.data.size>2*1024*1024)return reply({error:'asset_download_failed'},503);
  try{const rendered=await brandImage(new Uint8Array(await downloaded.data.arrayBuffer()));bytes=rendered.bytes;}catch{return reply({error:'asset_branding_failed'},503);}
 }else try{bytes=Uint8Array.from(atob(body.jpeg_base64),c=>c.charCodeAt(0));}catch{return reply({error:'invalid_image'},400);}

 if(bytes.length<4||bytes.length>2*1024*1024||bytes[0]!==255||bytes[1]!==216)return reply({error:'invalid_image'},400);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,32),path='infographics/'+job.item_id+'-'+hash+'.jpg';
 const stored=await db.storage.from('radin-graphics').upload(path,bytes,{contentType:'image/jpeg',upsert:false});if(stored.error&&String(stored.error.statusCode)!=='409')return reply({error:'asset_store_failed'},503);
 const url=db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl;
 if(new URL(url).origin!==new URL(base).origin)return reply({error:'invalid_storage_origin'},503);
 const saved=await db.from('infographic_studio_jobs').update({output_url:url,updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','ready').eq('updated_at',job.updated_at).eq('output_url',body.expected_url).select('id').maybeSingle();
 if(saved.error||!saved.data)return reply({error:'asset_source_changed'},409);
 await db.from('bot_activity').insert({item_id:job.item_id,event_type:'infographic_reviewed_asset_installed',actor:'support:reviewed_asset',details:{job_id:job.id,previous_url:job.output_url,output_url:url,new_ai_calls:0,budget_holds_unchanged:true,operation:body.action}});
 return reply({ok:true,job_id:job.id,output_url:url});
}
