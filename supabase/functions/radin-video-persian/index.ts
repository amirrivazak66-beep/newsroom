import {renderOnlyVideoLayout} from '../_shared/video-layout-repair.mjs';
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {activeAssistantIds} from '../_shared/assistant-access.mjs';
import {processVideoPersian} from '../_shared/video-persian-worker.mjs';
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'',bot=Deno.env.get('BOT_TOKEN')||'';
 if(!url||!key||!bot)return json({error:'not_configured'},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let allowed=Boolean(secret&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===secret);const cron=req.headers.get('x-radin-cron-secret');if(!allowed&&cron){const r=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!r.error&&r.data===true;}if(!allowed)return json({error:'Unauthorized'},401);
 const body=await req.text();if(body.length>150)return json({error:'invalid_request'},400);
 if(!['','{}'].includes(body.trim())){let input:any;try{input=JSON.parse(body);}catch{return json({error:'invalid_request'},400);}if(!input||Object.keys(input).length!==1||typeof input.render_only_job!=='string')return json({error:'invalid_request'},400);try{const staff=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462',...await activeAssistantIds(db)];return json(await renderOnlyVideoLayout(db,input.render_only_job,staff));}catch(e){return json({error:/^layout_[a-z_]+$/.test(String(e.message))?e.message:'layout_render_failed'},409);}}
 const claim=await db.rpc('claim_video_persian');if(claim.error)return json({error:'queue_unavailable'},503);const job=claim.data;if(!job)return json({ok:true,idle:true});
 let staff;try{staff=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462',...await activeAssistantIds(db)];}catch{await db.from('video_persian_jobs').update({state:'cancelled',error_code:'access_lookup_failed'}).eq('id',job.id);return json({error:'access_unavailable'},503);}
 if(!staff.includes(String(job.actor_id))){await db.from('video_persian_jobs').update({state:'cancelled',error_code:'access_revoked'}).eq('id',job.id);return json({ok:true,cancelled:true});}
 const telegram=async(method:string,payload:unknown)=>{const response=await fetch('https://api.telegram.org/bot'+bot+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)});return {response,result:await response.json()};};
 EdgeRuntime.waitUntil(processVideoPersian({db,job,telegram}).catch(()=>console.error('video_persian_stage_interrupted')));return json({ok:true,accepted:true},202);
});
