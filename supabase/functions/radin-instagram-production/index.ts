import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {activeAssistantIds} from '../_shared/assistant-access.mjs';
import {budgetedAiFetch} from '../_shared/ai.ts';
import {executePosterRead} from './core.mjs';
import {executePosterRender} from './render.ts';
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!key||!secret||req.headers.get('authorization')!=='Bearer '+key||req.headers.get('x-radin-telegram-secret')!==secret)return json({error:'Unauthorized'},401);
 let body:any;try{const text=await req.text();if(text.length>2000)return json({error:'request_too_large'},413);body=JSON.parse(text);}catch{return json({error:'invalid_json'},400);}
 if(!Number.isSafeInteger(body.actor)||!['quote','status','read','render','apply','direct','watermark'].includes(body.action)||!/^[a-f0-9-]{36}$/i.test(body.id||''))return json({error:'invalid_action'},400);
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'269401462','9129058355'],staff=[...owners,...await activeAssistantIds(db)];if(!staff.includes(String(body.actor)))return json({error:'access_denied'},403);
 const r=await db.rpc('instagram_production_action',{p_actor:body.actor,p_action:body.action,p_id:body.id,p_count:body.count||1,p_owner:owners.includes(String(body.actor))});if(r.error||!r.data)return json({error:'production_unavailable'},503);if(r.data.error)return json(r.data,409);
 if(r.data.execute&&!r.data.reused){
  if(r.data.execute==='read')await executePosterRead({db,job:r.data.job,key:Deno.env.get('OPENAI_API_KEY')||'',request:(url,options)=>budgetedAiFetch(db,r.data.job.item_id,url,options)});
  else await executePosterRender({db,job:r.data.job,botToken:Deno.env.get('BOT_TOKEN')||''});
  const s=await db.rpc('instagram_production_action',{p_actor:body.actor,p_action:'status',p_id:body.id,p_count:1,p_owner:owners.includes(String(body.actor))});if(s.error)return json({error:'production_status_unavailable'},503);if(s.data?.job)delete s.data.job.provider_receipt;return json({job:s.data?.job,error:s.data?.error});
 }
 // Provider raw receipts remain service-side; never expose keys or image data to Telegram.
 if(r.data.job)delete r.data.job.provider_receipt;
 return json(r.data);
});
