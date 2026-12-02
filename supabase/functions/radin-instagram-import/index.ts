import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {processInstagramImport} from '../_shared/instagram-import.mjs';
import {activeAssistantIds} from '../_shared/assistant-access.mjs';
const igJson=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return igJson({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'',providerKey=Deno.env.get('APIFY_API_TOKEN')||'',botToken=Deno.env.get('BOT_TOKEN')||'';
 if(!url||!key)return igJson({error:'server_configuration_missing'},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const bearer=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'',cron=req.headers.get('x-radin-cron-secret')||'';
 let allowed=Boolean(key&&secret&&bearer===key&&req.headers.get('x-radin-telegram-secret')===secret);
 if(!allowed&&cron){const {data,error}=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!error&&data===true;}
 if(!allowed)return igJson({error:'Unauthorized'},401);
 if(req.headers.get('x-radin-config-check')==='instagram'){
  let valid:boolean|null=null,status:number|null=null;
  if(providerKey.trim()){try{const response=await fetch('https://api.apify.com/v2/users/me',{headers:{authorization:'Bearer '+providerKey.trim()},redirect:'error',signal:AbortSignal.timeout(10000)});status=response.status;valid=response.ok;await response.body?.cancel();}catch{valid=null;}}
  return igJson({ok:true,provider_configured:Boolean(providerKey.trim()),bot_configured:Boolean(botToken.trim()),provider_valid:valid,provider_status:status});
 }
 if(!providerKey||!botToken)return igJson({ok:true,idle:true,reason:'instagram_provider_not_configured'});
 const {data:config,error}=await db.from('instagram_import_settings').select('enabled').eq('id',true).single();if(error)return igJson({error:'instagram_settings_unavailable'},503);if(!config?.enabled)return igJson({ok:true,idle:true});
 let body:any={};try{const text=await req.text();if(text.length>1000)return igJson({error:'request_too_large'},413);body=JSON.parse(text);}catch{return igJson({error:'invalid_json'},400);}
 let query=db.from('instagram_import_jobs').select('id,actor_id').in('state',['queued','submitted','ready']).order('created_at',{ascending:true}).limit(1);
 if(body.job_id){if(!/^[a-f0-9-]{36}$/i.test(body.job_id))return igJson({error:'invalid_job'},400);query=query.eq('id',body.job_id);}
 const {data:jobs,error:readError}=await query;if(readError)return igJson({error:'instagram_queue_unavailable'},503);const job=jobs?.[0];if(!job)return igJson({ok:true,idle:true});
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];let staff;try{staff=[...owners,...await activeAssistantIds(db)];}catch{return igJson({error:'staff_access_unavailable'},503);}
 if(!staff.includes(String(job.actor_id))){await db.from('instagram_import_jobs').update({state:'cancelled',error_code:'staff_access_revoked'}).eq('id',job.id);return igJson({ok:true,cancelled:true});}
 const telegram=async(method:string,payload:any)=>{const response=await fetch('https://api.telegram.org/bot'+botToken+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});return {response,result:await response.json()};};
 EdgeRuntime.waitUntil(processInstagramImport({db,jobId:job.id,telegram,botToken,providerKey}).catch(()=>console.error('instagram_import_task_interrupted')));
 return igJson({ok:true,accepted:true},202);
});
