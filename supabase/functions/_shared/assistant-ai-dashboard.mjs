import {withTomanDisplay} from './toman-display.mjs';
import {formatActorAiCosts} from './actor-ai-costs.mjs';
const assistantFa=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(n);
const assistantUsd=n=>'$'+Number(n).toFixed(3);
export function validateAssistantAiStatus(status,actor){
 if(!status||status.error||String(status.actor_id)!==String(actor)||!Number.isFinite(Date.parse(status.day_start)))throw Error('assistant_cost_unavailable');
 for(const n of [status.budget?.used_usd,status.budget?.daily_usd,status.budget?.remaining_usd,status.posters?.used,status.posters?.daily_limit,status.posters?.remaining])if(!Number.isFinite(Number(n))||n===null||Number(n)<0)throw Error('assistant_cost_unavailable');
 return status;
}
export function formatAssistantAiStatus(status){
 validateAssistantAiStatus(status,status.actor_id);const b=status.budget,p=status.posters;
 const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(status.day_start));
 return ['💳 هزینه کارهای AI — حساب شما','📅 روز ایران: '+date,'','💵 بودجهٔ روزانهٔ شما','مصرف/رزرو: '+assistantUsd(b.used_usd),'سقف روزانه: '+assistantUsd(b.daily_usd),'باقی‌مانده: '+assistantUsd(b.remaining_usd),'','🎨 پوستر خلاقانهٔ شما','تولید/رزرو: '+assistantFa(p.used)+' مورد','سقف روزانه: '+assistantFa(p.daily_limit)+' مورد','باقی‌مانده: '+assistantFa(p.remaining)+' مورد','','🔔 هشدار بودجه و تعداد پوستر: ۲۵٪، ۵۰٪، ۷۵٪ و ۹۵٪','روز جدید از ساعت ۰۰:۰۰ ایران محاسبه می‌شود. محدودیت‌های کل ربات هم اعمال می‌شوند.','مبالغ برآورد سامانه شامل رزروها هستند؛ موجودی رسمی OpenAI نیستند.'].join('\n');
}
export async function handleAssistantAiDashboard({db,telegram,answerCallback,update,ownerIds=[],isAssistant=false}){
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,text=String(m?.text||'').trim(),data=String(cb?.data||'');
 const requested=['💳 هزینه کارهای AI','🤖 مصرف AI','/my_ai_costs'].includes(text)||data.startsWith('assistantcost:');if(!requested)return false;const owner=ownerIds.map(String).includes(actor);
 telegram=withTomanDisplay(db,telegram);
 const send=text=>telegram('sendMessage',{chat_id:chat.id,text});
 if(chat?.type!=='private'||String(chat.id)!==actor||(!isAssistant&&!owner)){if(cb)await answerCallback(String(cb.id),'این گزارش فقط برای حساب فعال خودتان در گفت‌وگوی خصوصی است.');else if(chat)await send('این گزارش فقط برای دستیار فعال، در گفت‌وگوی خصوصی خودش در دسترس است.');return true;}
 if(cb){if(data!=='assistantcost:refresh'){await answerCallback(String(cb.id),'گزینهٔ گزارش معتبر نیست.');return true;}await answerCallback(String(cb.id));}
 const {data:costs,error:costError}=await db.rpc('actor_ai_cost_rows',{p_actor:Number(actor)});
 if(owner){try{if(costError)throw Error();await telegram('sendMessage',{chat_id:chat.id,text:formatActorAiCosts(costs,actor).slice(0,3900),reply_markup:{inline_keyboard:[[{text:'🔄 هزینه‌های خودم',callback_data:'assistantcost:refresh'}],[{text:'📊 گزارش کل ربات (مدیر)',callback_data:'botusage:month'}]]}});}catch{await send('گزارش هزینهٔ خودتان قابل دریافت نیست؛ عدد ساختگی نمایش داده نمی‌شود.');}return true;}
 let ownRows='ریز هزینه‌ها فعلاً قابل دریافت نیست.';try{if(!costError)ownRows=formatActorAiCosts(costs,actor);}catch{}
 const {data:status,error}=await db.rpc('assistant_ai_cost_status',{p_actor:Number(actor)});
 try{if(error)throw Error('unavailable');validateAssistantAiStatus(status,actor);await telegram('sendMessage',{chat_id:chat.id,text:(formatAssistantAiStatus(status)+'\n\n'+ownRows).slice(0,3900),reply_markup:{inline_keyboard:[[{text:'🔄 به‌روزرسانی مصرف من',callback_data:'assistantcost:refresh'}]]}});}catch{await send('گزارش مصرف شما در حال حاضر قابل دریافت نیست؛ عدد صفر یا ماندهٔ ساختگی نمایش داده نمی‌شود. کمی بعد دوباره تلاش کنید.');}return true;
}
export function formatAssistantBudgetAlert(alert,status){
 validateAssistantAiStatus(status,alert.assistant_id);const money=alert.metric==='budget',used=money?status.budget.used_usd:status.posters.used,limit=money?status.budget.daily_usd:status.posters.daily_limit,remaining=money?status.budget.remaining_usd:status.posters.remaining;
 return ['⚠️ هشدار '+(money?'بودجهٔ روزانهٔ شما':'سهمیهٔ پوستر خلاقانهٔ شما'),'مصرف/رزرو شما به آستانهٔ '+assistantFa(alert.threshold)+'٪ رسیده است.',money?'مصرف/رزرو: '+assistantUsd(used)+' از '+assistantUsd(limit):'تولید/رزرو: '+assistantFa(used)+' از '+assistantFa(limit)+' پوستر','باقی‌مانده: '+(money?assistantUsd(remaining):assistantFa(remaining)+' پوستر'),'برای وضعیت تازه، «💳 هزینه کارهای AI» را بزنید.'].join('\n');
}
export async function deliverAssistantBudgetAlerts(db,telegram,{now=()=>Date.now()}={}){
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
