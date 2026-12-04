// Presentation only: never rewrite callback_data, provider amounts, or editorial media captions.
async function readTomanRate(db){
 try{const r=await db.from('ai_cost_settings').select('fx_toman').eq('id',true).maybeSingle();const n=Number(r.data?.fx_toman);return !r.error&&Number.isFinite(n)&&n>0?n:null;}catch{return null;}
}
function displayTomanText(text,rate){
 const value=String(text);const format=n=>Number.isFinite(rate)&&rate>0?new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(Math.sign(Number(n))*Math.ceil(Math.abs(Number(n))*rate))+' تومان':'مبلغ تومانی نامشخص (نرخ در دسترس نیست)';
 return value.replace(/\$(-?[0-9]+(?:\.[0-9]+)?)(?![0-9.])/g,(_,n)=>format(n)).replace(/\b([0-9]+(?:\.[0-9]+)?) دلار/g,(_,n)=>format(n));
}
function withTomanDisplay(db,telegram){
 let ratePromise;
 return async(method,body)=>{
  const buttons=body.reply_markup?.inline_keyboard;
  const costPanel=/^(?:💰|💳|⚠️ هشدار|🎬 ترجمه و زیرنویس فارسی|سقف این درخواست|🎬 وضعیت ترجمه|📥 دریافت پست و ریلز عمومی اینستاگرام)/u.test(String(body.text||''));
  const hasMoney=s=>/\$-?[0-9]|[0-9] دلار/.test(String(s||''));
  const costButton=buttons?.flat().some(b=>/^(?:ig:fa:|botbudget:|rpr:|igf:)/.test(b.callback_data||'')&&hasMoney(b.text));
  const eligible=['sendMessage','editMessageText'].includes(method)&&(costPanel||costButton);
  if(!eligible||!hasMoney(body.text)&&!buttons?.flat().some(b=>hasMoney(b.text)))return telegram(method,body);
  ratePromise??=readTomanRate(db);const rate=await ratePromise;
  const converted={...body,text:displayTomanText(body.text,rate)};
  if(buttons)converted.reply_markup={...body.reply_markup,inline_keyboard:buttons.map(row=>row.map(b=>({...b,text:displayTomanText(b.text,rate)})))};
  return telegram(method,converted);
 };
}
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
 telegram=withTomanDisplay(db,telegram);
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
