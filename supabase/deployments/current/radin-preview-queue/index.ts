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
// Stable public error codes. Do not pass raw provider messages to Telegram.
function providerErrorCode(status,message,fallback){
 if(status===401)return /expired/i.test(String(message))?'ai_api_key_expired':'ai_authentication_failed';
 if(status===403)return 'ai_access_denied';
 if((status===402||status===429)&&/credit|quota|billing|balance/i.test(String(message)))return 'ai_credits_unavailable';
 return fallback;
}
function previewFailureMessage(reason){
 const saved='خبر ذخیره شده و منتشر نشده است.';
 if(/watermark_|واترمارک/.test(reason))return 'واترمارک کامل نشد؛ نسخهٔ بدون واترمارک منتشر نشد. برای جلوگیری از هزینهٔ تکراری، مدیر وضعیت پردازش را بررسی کند. '+saved;
 if(reason==='poster_choice_required')return 'روش طراحی هنوز انتخاب نشده است؛ «تلاش دوباره» را بزنید و روش را انتخاب کنید. '+saved;
 if(/economic_source_image_required/.test(reason))return 'برای پوستر اقتصادی، عکس خبر لازم است. عکس را همراه خبر بفرستید یا «انتخاب روش دیگر» را بزنید. هزینه‌ای برای ساخت پوستر کسر نشد. '+saved;
 if(/economic_gemini_busy/.test(reason))return 'سرویس آماده‌سازی تیتر موقتاً شلوغ است و تیتر اقتصادی آماده نشد؛ این خطا از دسترسی دستیار یا مبلغ بودجه نیست. کمی بعد «تلاش دوباره» را بزنید و روش اقتصادی را انتخاب کنید. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_gemini_timeout/.test(reason))return 'پاسخ سرویس آماده‌سازی تیتر در زمان مجاز نرسید؛ کمی بعد دوباره روش اقتصادی را انتخاب کنید. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_gemini_unavailable/.test(reason))return 'تیتر آماده نشد؛ مدیر سهمیه یا اتصال سرویس را بررسی کند. سرویس پولی جایگزین اجرا نشد. '+saved;
 if(/economic_graphic_edit_requires_creative/.test(reason))return 'برای ویرایش تصویری، ابتدا پوستر خلاقانه AI (پولی) را انتخاب کنید. '+saved;
 if(/ai_budget_assistant_poster_limit/.test(reason))return 'سقف تعداد پوستر خلاقانهٔ روزانهٔ این دستیار رسیده است؛ شمارش بر اساس روز ایران است. پوستر اقتصادی از این سهمیه کم نمی‌شود. '+saved;
 if(/ai_budget_retry_limit/.test(reason))return 'تعداد تلاش مجاز این درخواست تمام شد؛ این خطا مربوط به مبلغ بودجه نیست. برای درخواست دستی جدید «تلاش دوباره» را بزنید و روش طراحی را انتخاب کنید. '+saved;
 if(/ai_budget_daily_limit/.test(reason))return 'سقف هزینهٔ روزانه پر شده است؛ مدیر اصلی سقف روزانه را در /budget بررسی کند. '+saved;
 if(/ai_budget_monthly_limit/.test(reason))return 'سقف هزینهٔ ماهانه پر شده است؛ مدیر اصلی سقف ماهانه را در /budget بررسی کند. '+saved;
 if(/ai_budget_assistant_limit/.test(reason))return 'سقف هزینهٔ روزانهٔ این دستیار کافی نیست؛ افزایش سقف کل به‌تنهایی سهم دستیار را تغییر نمی‌دهد. مدیر اصلی سهم دستیار را در /budget بررسی کند. '+saved;
 if(/ai_budget_minimum_balance/.test(reason))return 'ماندهٔ محاسباتی پس از رزرو به حداقل تعیین‌شده می‌رسد؛ افزایش سقف روزانه این محدودیت را تغییر نمی‌دهد. مدیر اصلی مانده و حداقل را در /budget بررسی کند. '+saved;
 if(/ai_budget_request_limit/.test(reason))return 'سقف تعداد درخواست‌های روزانه رسیده است؛ این محدودیت با سقف مبلغ متفاوت است. '+saved;
 if(/ai_budget_/.test(reason))return 'بررسی بودجه کامل نشد؛ تولید برای حفظ اعتبار متوقف شد. مدیر اصلی /budget را بررسی کند. '+saved;
 if(/ai_api_key_expired/.test(reason))return 'آماده‌سازی متوقف شد: کلید API هوش مصنوعی منقضی شده است. مدیر باید کلید سرویس را در تنظیمات امن سرور جایگزین کند. '+saved;
 if(/ai_authentication_failed/.test(reason))return 'آماده‌سازی متوقف شد: سرویس هوش مصنوعی کلید API را معتبر نمی‌داند. مدیر باید تنظیمات اتصال را بررسی کند. '+saved;
 if(/ai_access_denied/.test(reason))return 'آماده‌سازی متوقف شد: دسترسی سرویس هوش مصنوعی به مدل مجاز نیست. '+saved;
 if(/ai_credits_unavailable/.test(reason))return 'آماده‌سازی متوقف شد: اعتبار یا سهمیه سرویس هوش مصنوعی کافی نیست. '+saved;
 return 'آماده‌سازی در تعداد تلاش مجاز کامل نشد. '+saved;
}

function budgetPolicyText(status){
 const p=status.policy, money=n=>'$'+Number(n||0).toFixed(4);
 const lines=['💰 بودجه و محدودیت‌های AI','سقف کل روزانه: '+money(p.daily_usd)+' — مصرف/رزرو: '+money(status.daily_spent),'سقف کل ماهانه: '+money(p.monthly_usd)+' — مصرف/رزرو: '+money(status.monthly_spent),'سقف پیش‌فرض روزانه هر دستیار: '+money(p.assistant_daily_usd),'تلاش مجدد: '+p.max_retries+' بار (علاوه بر تلاش اولیه)','توقف تولید پیش از رسیدن مانده به: '+money(p.minimum_balance_usd),'هشدار: مصرف '+p.warning_percent+'٪ بودجه','ماندهٔ تخمینی پس از رزروها: '+money(status.remaining_usd),'روز و ماه بر اساس وقت ایران محاسبه می‌شوند. سهم دستیار داخل سقف کل است.'];
 for(const a of status.assistants||[])lines.push('دستیار '+a.id+': '+money(a.spent)+' از '+money(a.daily_usd)+' روزانه');
 lines.push('مبالغ برآورد سامانه‌اند؛ رزرو قبل از تماس AI انجام می‌شود و پس از ثبت نتیجه تسویه می‌شود.');return lines.join('\n');
}
async function handleBudgetControls({db,telegram,answerCallback,update,ownerIds}){
 const cb=update.callback_query,msg=update.message??update.edited_message,chat=cb?.message?.chat??msg?.chat,actor=String(cb?.from?.id??msg?.from?.id??'');
 const text=String(msg?.text||'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/٫/g,'.');
 const data=String(cb?.data||'');if(!data.startsWith('botbudget:')&&!/^\/budget(?:@[A-Za-z0-9_]+)?(?:\s|$)/.test(text))return false;
 const privateOwner=ownerIds.includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!privateOwner){if(cb)await answerCallback(String(cb.id),'تنظیم بودجه فقط در اختیار مدیر اصلی و در گفت‌وگوی خصوصی است.');else if(chat)await telegram('sendMessage',{chat_id:chat.id,text:'تنظیم بودجه فقط در اختیار مدیر اصلی است.'});return true;}
 if(cb)await answerCallback(String(cb.id));
 const send=body=>telegram('sendMessage',{chat_id:chat.id,...body});
 let key,value,assistant;
 const command=text.split(/\s+/);const parts=data.split(':');
 if(command[1]==='set'&&command.length===4){key=command[2];value=Number(command[3]);}
 else if(command[1]==='assistant'&&command.length===4){key='assistant';assistant=command[2];value=Number(command[3]);}
 else if(parts[1]==='set'&&parts.length===4){key=parts[2];value=Number(parts[3]);}
 else if(parts[1]==='allocate'&&parts.length===4){key='assistant';assistant=parts[2];value=Number(parts[3]);}
 if(key){
  if(!['daily','monthly','assistant','retries','minimum','warning'].includes(key)||!Number.isFinite(value)||value<0||assistant&&!/^[1-9][0-9]{0,15}$/.test(assistant)) {await send({text:'مقدار یا شناسه معتبر نیست.'});return true;}
  const {error}=await db.rpc('update_ai_budget_policy',{p_key:key,p_value:value,p_actor:'telegram:'+actor,p_assistant:assistant?Number(assistant):null});
  if(error){await send({text:'تنظیم بودجه ذخیره نشد؛ مقدار را بررسی کنید. تخصیص فقط برای دستیار فعال ممکن است.'});return true;}
 }
 const {data:status,error}=await db.rpc('ai_budget_status');
 if(error||!status){await send({text:'خواندن تنظیمات بودجه انجام نشد.'});return true;}
 const keyboard=[];
 const options={daily:[.5,1,2,5,10],monthly:[10,20,30,50,100],assistant:[.5,1,2,5],retries:[0,1,2,3],minimum:[0,.5,1,2,5],warning:[25,50,75,90]};
 if(parts[1]==='edit'&&options[parts[2]]){
  const field=parts[2];for(const v of options[field])keyboard.push([{text:String(v)+(field==='retries'?' بار':field==='warning'?'٪':' دلار'),callback_data:'botbudget:set:'+field+':'+v}]);
 }else if(parts[1]==='assistants'){
  for(const a of status.assistants||[])keyboard.push([{text:'سهمیه دستیار '+a.id,callback_data:'botbudget:person:'+a.id}]);
 }else if(parts[1]==='person'&&/^[1-9][0-9]{0,15}$/.test(parts[2]||'')){
  for(const v of [.5,1,2,5])keyboard.push([{text:'روزانه '+v+' دلار',callback_data:'botbudget:allocate:'+parts[2]+':'+v}]);
 }else{
  for(const [field,label] of [['daily','سقف کل روزانه'],['monthly','سقف کل ماهانه'],['assistant','پیش‌فرض دستیار'],['retries','تلاش مجدد'],['minimum','حداقل مانده'],['warning','درصد هشدار']])keyboard.push([{text:'✏️ '+label,callback_data:'botbudget:edit:'+field}]);
  keyboard.push([{text:'👥 تخصیص اختصاصی دستیار',callback_data:'botbudget:assistants'}]);
 }
 keyboard.push([{text:'🔄 بودجه و محدودیت‌ها',callback_data:'botbudget:show'}]);
 await send({text:budgetPolicyText(status)+'\n\nمقدار دلخواه با دستور:\n/budget set daily 1.5\n/budget set monthly 30\n/budget assistant ID 2\nکلیدها: daily / monthly / assistant / retries / minimum / warning',reply_markup:{inline_keyboard:keyboard}});return true;
}
async function deliverBudgetAlerts(db,telegram,ownerIds){
 telegram=withTomanDisplay(db,telegram);
 const {data:pending,error}=await db.from('ai_budget_alerts').select('id,scope,assistant_id,threshold,spent_usd,limit_usd').eq('state','pending').order('created_at',{ascending:true}).limit(20);
 if(error)return;
 for(const alert of pending||[]){
  const {data:claimed,error:claimError}=await db.from('ai_budget_alerts').update({state:'sending'}).eq('id',alert.id).eq('state','pending').select('id').maybeSingle();
  if(claimError||!claimed)continue;
  let outcome='sent';
  for(const owner of [...new Set(ownerIds)]){
   try{const sent=await telegram('sendMessage',{chat_id:owner,text:'⚠️ هشدار بودجه AI\n'+(alert.scope==='assistant'?'دستیار '+alert.assistant_id:alert.scope==='monthly'?'بودجه ماهانه':'بودجه روزانه')+' به آستانهٔ '+alert.threshold+'٪ رسیده است.\nمصرف/رزرو: $'+Number(alert.spent_usd).toFixed(4)+' از $'+Number(alert.limit_usd).toFixed(4)+'\nبرای تنظیم سهمیه /budget را بزنید.'});if(!sent.response.ok||sent.result?.ok!==true)outcome='failed';}catch{outcome='unknown';}
  }
  await db.from('ai_budget_alerts').update({state:outcome}).eq('id',alert.id).eq('state','sending');
 }
}

// Server-side only. No cached authorization: revocation applies on the next update.
function assistantId(value){
 const id=String(value||'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
 return /^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))?id:null;
}
async function activeAssistantIds(db){
 const {data,error}=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);
 if(error)throw new Error('assistant_access_lookup_failed');
 return (data||[]).map(row=>assistantId(row.telegram_user_id)).filter(Boolean);
}
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const secret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
  if (!url || !key || !secret) return json({ error: "Server configuration missing" }, 500);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  let authorized = bearer === key && req.headers.get("x-radin-telegram-secret") === secret;
  const cron = req.headers.get("x-radin-cron-secret") || "";
  if (!authorized && cron) {
    const result = await db.rpc("verify_radin_cron_secret", { candidate: cron });
    authorized = !result.error && result.data === true;
  }
  if (!authorized) return json({ error: "Unauthorized" }, 401);
  const adminIds = [...new Set([...(Deno.env.get("ADMIN_USER_IDS") || "").split(",").map(x => x.trim()).filter(x => /^\d+$/.test(x)), "9129058355", "269401462"])];
  const budgetOwners=[...adminIds];
  EdgeRuntime.waitUntil(deliverBudgetAlerts(db,async(method,body)=>{const response=await fetch('https://api.telegram.org/bot'+(Deno.env.get('BOT_TOKEN')||'')+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return {response,result:await response.json().catch(()=>({}))};},budgetOwners));
  adminIds.push(...await activeAssistantIds(db));
  const { error: fillError } = await db.rpc("fill_radin_publish_queue", { p_admin_chat_ids: adminIds });
  if (fillError) console.error("Publish queue refill failed", fillError.code || "database_error");
  const { data: jobs, error } = await db.rpc("claim_radin_preview");
  if (error) return json({ error: "Processing queue unavailable" }, 503);
  const job = jobs?.[0];
  if (!job) return json({ ok: true, idle: true });
  EdgeRuntime.waitUntil((async () => {
    let failure: string | null = null;
    try {
      const { data: item, error: readError } = await db.from("news_items")
        .select("published,review_status,telegram_preview_message_id,graphic_image_url,telegram_generate_graphic")
        .eq("id", job.item_id).maybeSingle();
      if (readError) throw new Error("Could not read queued story");
      if (item && !item.published && item.review_status !== "rejected" &&
          !(item.telegram_preview_message_id && (item.graphic_image_url || item.telegram_generate_graphic === false))) {
        const response = await fetch(url + "/functions/v1/radin-graphic-worker", {
          method: "POST", headers: { "content-type": "application/json", apikey: key,
            authorization: "Bearer " + key, "x-radin-telegram-secret": secret },
          body: JSON.stringify({ item_id: job.item_id, trigger: "scheduled" }), signal: AbortSignal.timeout(140000),
        });
        const result = await response.json().catch(() => ({}));
        const row = result.results?.find((x: any) => x.id === job.item_id);
        if (!response.ok || !row?.ok) throw new Error(String(row?.error || result.error || "Preview preparation failed").slice(0, 300));
      }
    } catch (error) { failure = error instanceof Error ? error.message.slice(0, 300) : "Preview preparation failed"; }
    const { data: finished, error: finishError } = await db.rpc("finish_radin_preview_v2", {
      p_item_id: job.item_id, p_lease: job.lease_token, p_error: failure,
    });
    if (finishError || !finished) {
      console.error("Preview completion not committed; lease will retry"); return;
    }
    if (!failure) {
      const result = await db.rpc("fill_radin_publish_queue", { p_admin_chat_ids: adminIds });
      if (result.error) console.error("Publish queue refill failed", result.error.code || "database_error");
    } else {
      await db.from("bot_activity").insert({ event_type: "graphic_failed", item_id: job.item_id,
        actor: "preview_queue", details: { reason: failure, attempt: job.attempts } });
      if (finished === "failed") {
        const token = Deno.env.get("BOT_TOKEN") || "";
        if (token) await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
          method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15000),
          body: JSON.stringify({ chat_id: job.chat_id, text: previewFailureMessage(failure),
            reply_markup: { inline_keyboard: [[{ text: failure === "economic_source_image_required" ? "انتخاب روش دیگر" : "🔄 تلاش دوباره", callback_data: "designposter:" + job.item_id }, { text: "لغو خبر", callback_data: "botqueue:discard:" + job.item_id }]] } }),
        }).then(async response => {
          const receipt = await response.json().catch(() => ({}));
          if (!response.ok || receipt?.ok !== true) console.error("Preview failure notice was not delivered");
        }).catch(() => console.error("Preview failure notice was not delivered"));
      }
    }
    // Each response ends quickly; a fresh invocation handles the next story.
    // The database lease prevents overlapping renders, including cron retries.
    await fetch(url + "/functions/v1/radin-preview-queue", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key,
        "x-radin-telegram-secret": secret }, body: "{}", signal: AbortSignal.timeout(15000),
    }).catch(() => console.error("Next preview wake-up failed; cron will retry"));
  })().catch(() => console.error("Preview task interrupted; lease will retry")));
  return json({ ok: true, accepted: true, item_id: job.item_id }, 202);
});




