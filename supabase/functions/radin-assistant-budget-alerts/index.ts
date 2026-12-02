import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {deliverAssistantBudgetAlerts} from '../_shared/assistant-ai-dashboard.mjs';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'',bot=Deno.env.get('BOT_TOKEN')||'';
 if(!url||!key||!bot)return json({error:'server_configuration_missing'},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let allowed=Boolean(secret&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===secret);const cron=req.headers.get('x-radin-cron-secret');
 if(!allowed&&cron){const r=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!r.error&&r.data===true;}
 if(!allowed)return json({error:'Unauthorized'},401);
 const telegram=async(method:string,body:any)=>{const response=await fetch('https://api.telegram.org/bot'+bot+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});return {response,result:await response.json().catch(()=>({}))};};
 EdgeRuntime.waitUntil(deliverAssistantBudgetAlerts(db,telegram).catch(()=>console.error('assistant_budget_alert_delivery_incomplete')));
 return json({ok:true,accepted:true},202);
});
