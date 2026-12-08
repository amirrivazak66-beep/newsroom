export async function guardedAiRequest(db,itemId,url,options,{fetcher=fetch,makeError=message=>new Error(message),budgetProvider}={}){
 const provider=budgetProvider??(url.includes('generativelanguage.googleapis.com')?'gemini':url.includes('/responses')?'research':'openai');
 const kind=url.includes('/images/')?'image':'text';
 const {data:reservation,error}=await db.rpc('reserve_ai_budget',{p_item:itemId,p_kind:kind,p_provider:provider});
 if(error||reservation?.allowed!==true)throw makeError(error?'ai_budget_unavailable':reservation?.reason||'ai_budget_denied');
 const finish=state=>db.rpc('finish_ai_budget',{p_id:reservation.id,p_state:state});
 let response;
 try{response=await fetcher(url,options);}catch{await finish('unknown');throw makeError('ai_provider_timeout');}
 let result;
 try{result=await response.json();}catch{
  await finish(response.ok||response.status>=500?'unknown':'failed');
  throw makeError('ai_provider_invalid_response');
 }
 if(!response.ok)await finish(response.status>=500?'unknown':'failed');
 const usageKey=provider==='gemini'?'usageMetadata':'usage';
 result[usageKey]={...(result[usageKey]||{}),_radin_budget_id:reservation.id};
 const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');headers.set('content-type','application/json');
 return new Response(JSON.stringify(result),{status:response.status,headers});
}
