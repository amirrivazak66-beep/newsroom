import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
const assistantFa=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(n);
const assistantUsd=n=>'$'+Number(n).toFixed(3);
function validateAssistantAiStatus(status,actor){
 if(!status||status.error||String(status.actor_id)!==String(actor)||!Number.isFinite(Date.parse(status.day_start)))throw Error('assistant_cost_unavailable');
 for(const n of [status.budget?.used_usd,status.budget?.daily_usd,status.budget?.remaining_usd,status.posters?.used,status.posters?.daily_limit,status.posters?.remaining])if(!Number.isFinite(Number(n))||n===null||Number(n)<0)throw Error('assistant_cost_unavailable');
 return status;
}
function formatAssistantBudgetAlert(alert,status){
 validateAssistantAiStatus(status,alert.assistant_id);const money=alert.metric==='budget',used=money?status.budget.used_usd:status.posters.used,limit=money?status.budget.daily_usd:status.posters.daily_limit,remaining=money?status.budget.remaining_usd:status.posters.remaining;
 return ['⚠️ هشدار '+(money?'بودجهٔ روزانهٔ شما':'سهمیهٔ پوستر خلاقانهٔ شما'),'مصرف/رزرو شما به آستانهٔ '+assistantFa(alert.threshold)+'٪ رسیده است.',money?'مصرف/رزرو: '+assistantUsd(used)+' از '+assistantUsd(limit):'تولید/رزرو: '+assistantFa(used)+' از '+assistantFa(limit)+' پوستر','باقی‌مانده: '+(money?assistantUsd(remaining):assistantFa(remaining)+' پوستر'),'برای وضعیت تازه، «💳 هزینه کارهای AI» را بزنید.'].join('\n');
}
async function deliverAssistantBudgetAlerts(db,telegram,{now=()=>Date.now()}={}){
 const queued=await db.rpc('queue_assistant_ai_alerts');if(queued.error)throw Error('assistant_alert_queue_unavailable');
 const {data:alerts,error}=await db.from('assistant_ai_budget_alerts').select('*').eq('state','pending').order('created_at',{ascending:true}).limit(8);if(error)throw Error('assistant_alert_queue_unavailable');
 const deadline=now()+45000;
 for(const alert of alerts||[]){
  if(now()>deadline)break;
  const claimed=await db.from('assistant_ai_budget_alerts').update({state:'sending',updated_at:new Date(now()).toISOString()}).eq('id',alert.id).eq('state','pending').select('id').maybeSingle();if(claimed.error||!claimed.data)continue;
  const finish=state=>db.from('assistant_ai_budget_alerts').update({state,updated_at:new Date(now()).toISOString()}).eq('id',alert.id).eq('state','sending');
  const {data:status,error:statusError}=await db.rpc('assistant_ai_cost_status',{p_actor:Number(alert.assistant_id)});
  if(statusError||status?.error){await finish(status?.error==='assistant_access_denied'?'superseded':'failed');continue;}
  try{validateAssistantAiStatus(status,alert.assistant_id);}catch{await finish('failed');continue;}
  const used=alert.metric==='budget'?Number(status.budget.used_usd):Number(status.posters.used),cap=alert.metric==='budget'?Number(status.budget.daily_usd):Number(status.posters.daily_limit);
  if(Date.parse(status.day_start)!==Date.parse(alert.period_start)||cap<=0||used*100<cap*alert.threshold){await finish('superseded');continue;}
  try{const sent=await telegram('sendMessage',{chat_id:alert.assistant_id,text:formatAssistantBudgetAlert(alert,status),reply_markup:{inline_keyboard:[[{text:'💳 وضعیت مصرف من',callback_data:'assistantcost:refresh'}]]}});await finish(sent.response?.ok&&sent.result?.ok===true?'sent':sent.result?.ok===false?'failed':'unknown');}catch{await finish('unknown');}
 }
}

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
