// Generated economic/creative templates must never receive an added watermark.
export function isGeneratedTemplateUrl(base,itemId,value){
 const prefix=base+'/storage/v1/object/public/radin-graphics/';if(typeof value!=='string'||!value.startsWith(prefix))return false;
 const path=value.slice(prefix.length),id=String(itemId);
 return (path.startsWith('news/'+id+'-')&&path.endsWith('.png'))||(path.startsWith('instagram/story/'+id+'-')&&path.endsWith('.png'))||(path.startsWith('infographics/'+id+'-')&&/\.(?:png|jpg)$/.test(path))||(path.startsWith('news-submissions/ai-'+id+'-')&&path.endsWith('.jpg'))||path==='news-submissions/template-'+id+'.png';
}
export async function cleanGeneratedTemplateUrl(db,base,itemId,value,{required=false}={}){
 if(isGeneratedTemplateUrl(base,itemId,value))return value;
 const prefix=base+'/storage/v1/object/public/radin-graphics/watermark/'+itemId+'/';
 if(typeof value!=='string'||!value.startsWith(prefix)){if(required&&String(value).includes('/radin-graphics/watermark/'))throw Error('template_original_invalid');return null;}
 const target=value.slice(prefix.length).replace(/\.png$/,'');if(!/^[a-f0-9]{64}$/.test(target))throw Error('template_original_invalid');
 const hash=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 for(const dir of ['news','instagram/story','infographics','news-submissions']){
  const {data:files,error}=await db.storage.from('radin-graphics').list(dir,{search:itemId,limit:1000,sortBy:{column:'name',order:'desc'}});
  if(error)throw Error('template_original_lookup_failed');
  for(const file of files||[]){const candidate=base+'/storage/v1/object/public/radin-graphics/'+dir+'/'+file.name;if(!isGeneratedTemplateUrl(base,itemId,candidate))continue;
   if(await hash('radin-v1|'+itemId+'|image|'+candidate)===target)return candidate;
  }
 }
 if(required)throw Error('template_original_unavailable');return null;
}
