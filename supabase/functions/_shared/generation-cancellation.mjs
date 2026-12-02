// A manual item_id is a new human instruction. Batch processing must honor cancellations.
export async function applyGenerationCancellations(db,query,itemId){
 if(itemId)return {query,error:null};
 const {data,error}=await db.from('bot_activity').select('item_id').eq('event_type','generation_cancelled').limit(1001);
 if(error||(data||[]).length>1000)return {query:null,error:'generation_cancellation_lookup_failed'};
 const ids=[...new Set((data||[]).map(row=>String(row.item_id||'')).filter(id=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)))];
 return {query:ids.length?query.not('id','in','('+ids.join(',')+')'):query,error:null};
}
