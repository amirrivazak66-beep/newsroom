// One slot per paid poster image request. Monetary controls remain in the supplied request function.
export async function guardedPosterRequest(db,itemId,url,options,request){
 const {data:quota,error}=await db.rpc('reserve_assistant_poster',{p_item:itemId});
 if(error||quota?.allowed!==true)throw new Error(error?'ai_budget_poster_quota_unavailable':quota?.reason||'ai_budget_assistant_poster_limit');
 const finish=async state=>{if(quota.id)await db.rpc('finish_assistant_poster',{p_id:quota.id,p_state:state});};
 let response;
 try{response=await request(db,itemId,url,options);}catch(e){await finish(/^ai_budget_/.test(String(e?.message))?'failed':'unknown');throw e;}
 let result;try{result=await response.json();}catch(e){await finish(response.ok||response.status>=500?'unknown':'failed');throw e;}
 const image=result?.data?.[0],success=response.ok&&typeof image?.b64_json==='string'&&image.b64_json.length>=1000;
 await finish(success?'succeeded':response.status>=500?'unknown':'failed');
 if(quota.id)result.usage={...(result.usage||{}),_radin_poster_slot:quota.id};
 const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');headers.set('content-type','application/json');
 return new Response(JSON.stringify(result),{status:response.status,headers});
}
