import {handleInfographicQueueWorker} from './queue-worker.mjs';
import {renderRadinInfographic} from './branding-codec.ts';
import {handleStudioAssetRepair} from './asset-repair.mjs';
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {budgetedAiFetch} from '../_shared/ai.ts';
import {loadTrialBrand} from '../_shared/trial-branding.mjs';
import {executeStudioStage} from './core.mjs';
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(req.headers.has('x-radin-cron-secret')){if(!key||!base)return json({error:'server_configuration_missing'},503);const repairDb=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});if(req.headers.get('x-radin-task')==='infographic-queue')return handleInfographicQueueWorker(req,{db:repairDb,botToken:Deno.env.get('BOT_TOKEN')||''});return handleStudioAssetRepair(req,{db:repairDb,base,brandImage:renderRadinInfographic});}
 if(!key||!secret||req.headers.get('authorization')!=='Bearer '+key||req.headers.get('x-radin-telegram-secret')!==secret)return json({error:'Unauthorized'},401);
 let body:any;try{const text=await req.text();if(text.length>35000)return json({error:'request_too_large'},413);body=JSON.parse(text);}catch{return json({error:'invalid_json'},400);}
 const actor=String(body.actor||''),owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];if(!/^[1-9][0-9]{0,15}$/.test(actor)||!Number.isSafeInteger(Number(actor)))return json({error:'invalid_actor'},400);
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}}),owner=owners.includes(actor);
 if(['queue_quote','queue_confirm','queue_list','queue_cancel'].includes(body.action)){const q=await db.rpc('infographic_queue_action',{p_actor:Number(actor),p_owner:owner,p_action:body.action.slice(6),p_id:body.id||null});if(q.error)return json({error:'infographic_queue_unavailable'},503);return json(q.data,q.data?.error?409:200);}
 const r=await db.rpc('infographic_studio_action',{p_actor:Number(actor),p_owner:owner,p_action:body.action,p_id:body.id||null,p_kind:body.kind||null,p_edit:body.edit||null});if(r.error)return json({error:String(r.error.message||'studio_unavailable').slice(0,150)},409);if(r.data?.error)return json(r.data,409);
 if(body.action==='run'&&r.data.operation&&!r.data.reused){const job=r.data.job,brand=r.data.operation==='design'?await loadTrialBrand(db,Number(actor),owners):null;await executeStudioStage({db,job,operation:r.data.operation,cap:Number(r.data.cap_usd),base,token:Deno.env.get('BOT_TOKEN')||'',key:Deno.env.get('OPENAI_API_KEY')||'',brand,decorateImage:brand?undefined:renderRadinInfographic,request:(url,options)=>budgetedAiFetch(db,job.item_id,url,options)});const s=await db.rpc('infographic_studio_action',{p_actor:Number(actor),p_owner:owner,p_action:'status',p_id:job.id});if(s.error)return json({error:'studio_status_unavailable'},503);return json(s.data);}
 return json(r.data);
});
