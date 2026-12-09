export async function studioReadObject(bucket,path){
 const sep=path.lastIndexOf("/");
 const prefix=path.slice(0,sep),leaf=path.slice(sep+1);
 if(sep<1||!leaf)throw Error("studio_storage_read_unavailable");
 const found=await bucket.list(prefix,{search:leaf,limit:10});
 if(found.error||!Array.isArray(found.data))throw Error("studio_storage_read_unavailable");
 if(!found.data.some(entry=>entry.name===leaf&&entry.id))return null;
 const r=await bucket.download(path);
 if(!r.data||r.error)throw Error("studio_storage_read_unavailable");
 return r.data;
}
const RECOVERABLE_BEFORE_SYNTHESIS=new Set(["studio_storage_read_unavailable","studio_renderer_not_ready","studio_source_unavailable"]);
export async function studioOfferState(state,getLock){
 if(!RECOVERABLE_BEFORE_SYNTHESIS.has(state))return state;
 const locks=await Promise.all(["synthesis","render","delivery"].map(getLock));
 return locks.some(Boolean)?state:"ready";
}
