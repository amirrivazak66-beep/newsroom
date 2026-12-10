import {inspectTelegramPublicationLogo,logoGateMessage} from "../_shared/telegram_logo_gate.ts";
import {handleInstagramProduction} from '../_shared/instagram-production-bot.mjs';
import {collectInfographicAlbum,handleInfographicStudio} from '../_shared/infographic-studio-bot.mjs';
import {handlePlainVideoWatermark} from '../_shared/plain-video-watermark-controls.mjs';
import {handleManualNewsSchedule} from '../_shared/manual-news-schedule.mjs';
import {handleBotSupportCenter} from '../_shared/bot-support-center.mjs';
import {telegramSubtitleOffer} from '../_shared/telegram-video-source.mjs';
import {handleAssistantAiDashboard} from '../_shared/assistant-ai-dashboard.mjs';
import {canManageEconomicTemplate} from '../_shared/economic-template-access.mjs';
import { isVideoCoverItem, posterChoiceText } from '../_shared/poster-choice.mjs';
import {handleInstagramBot} from "../_shared/instagram-bot.mjs";
import {handleEconomicTemplate} from "../_shared/economic-template.mjs";
import {guardedAiRequest} from "../_shared/ai-budget-guard.mjs";
import {posterChoiceMarkup,parsePosterChoice} from "../_shared/poster-choice.mjs";
import {handleBudgetControls} from "../_shared/budget-controls.mjs";
import {aiCostRange,formatAiCostReport} from "../_shared/ai-cost-report.mjs";
import {prepareInfographicPublication,publishInfographic} from "../_shared/infographic-publication.mjs";
import {canonicalEditorial,editorialCaption,cleanEditorialBody} from "../_shared/editorial.ts";
import { handleTrialBrandSetup, loadTrialBrand, buildTrialBrandSvg } from "../_shared/trial-branding.mjs";
import { activeAssistantIds, assistantCallbackAllowed, handleAssistantFlow } from "../_shared/assistant-access.mjs";
import { buildNewsroomMenu } from "../_shared/bot-menu.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { publicSourceFetch, limitedBody } from "../_shared/public-fetch.ts";
import { deliverEditorialPreview } from "../_shared/telegram-preview.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: true, service: "radin-telegram-webhook" });

  const botToken = Deno.env.get("BOT_TOKEN");
  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const configuredAdminIds = (Deno.env.get("ADMIN_USER_IDS") ?? "")
    .split(",").map((x) => x.trim()).filter(Boolean);
  const ownerIds = [...new Set([...configuredAdminIds, "9129058355", "269401462"])];
  let adminIds = [...ownerIds];

  if (!botToken || !webhookSecret || !supabaseUrl || !serviceKey || !anonKey) {
    console.error("Telegram workflow server configuration is incomplete");
    return json({ ok: false, error: "server_not_configured" }, 500);
  }

  const receivedSecret = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (receivedSecret.length !== webhookSecret.length || receivedSecret !== webhookSecret) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  let update: any;
  try { update = await req.json(); }
  catch { return json({ ok: false, error: "invalid_json" }, 400); }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const telegram = async (method: string, body: Record<string, unknown> | FormData) => {
    const multipart = typeof FormData !== "undefined" && body instanceof FormData;
    const response = await fetch("https://api.telegram.org/bot" + botToken + "/" + method, {
      method: "POST",
      headers: multipart ? undefined : { "content-type": "application/json" },
      body: multipart ? body as FormData : JSON.stringify(body),
      signal: AbortSignal.timeout(method === "answerCallbackQuery" ? 3000 : 25000),
    });
    let result: any = {};
    try { result = await response.json(); } catch {}
    if (!response.ok || result?.ok === false) {
      console.error("Telegram API call failed", method, response.status, String(result?.description || "unknown").slice(0, 220));
    }
    return { response, result };
  };
  let requestIsOwner = false;
  let requestCanManageEconomicTemplate = false;
  const mainMenuReplyMarkup = (isAdmin: boolean, trialActive = false) => {
    const menu = buildNewsroomMenu(isAdmin,trialActive);
    if(!isAdmin && trialActive)menu.keyboard.push([{text:"🎨 برند من"}]);
    if(isAdmin && !requestIsOwner) menu.keyboard = menu.keyboard.map((row:any[])=>row.filter(button=>!["⚙️ تنظیمات ربات"].includes(button.text))).filter((row:any[])=>row.length);
    if(requestIsOwner) menu.keyboard.push([{text:"👥 مدیریت دستیارها"}]);
    if(isAdmin&&(requestIsOwner||requestCanManageEconomicTemplate))menu.keyboard.push([{text:"🎨 قالب اقتصادی مشترک"}]);
    if(requestIsOwner)menu.keyboard.push([{text:"🔐 دسترسی قالب اقتصادی"}]);
    if(requestIsOwner)menu.keyboard.push([{text:"💰 بودجه /budget"}],[{text:"🏷 لوگو و واترمارک ویدیوهای فورواردی تلگرام"}],[{text:"📝 فعال‌سازی زیرنویس ویدیوهای زبان فارسی"}]);
    if(isAdmin)menu.keyboard.unshift([{text:"🛠 پشتیبانی و تعمیر"}]);
    if(isAdmin)menu.keyboard.push([{text:"📅 زمان‌بندی دستی خبر"}],[{text:"📊 اینفوگرافیک از بنر و آلبوم"}]);
    if(isAdmin)menu.keyboard.push([{text:"📥 دریافت از اینستاگرام"}]);
    return menu;
  };
  const answerCallback = async (id: string, text?: string) => {
    try { await telegram("answerCallbackQuery", { callback_query_id: id, text: text || "", show_alert: Boolean(text) }); }
    catch { console.warn("callback_ack_timeout"); }
  };
  const getTrialAccount = async (userId: string) => {
    if (!/^\d+$/.test(userId)) return null;
    const { data, error } = await db.from("telegram_trial_accounts")
      .select("telegram_user_id,chat_id,first_name,last_name,username,registration_source,consent_at,phone_verified_at,trial_started_at,trial_expires_at")
      .eq("telegram_user_id", userId).maybeSingle();
    if (error) {
      console.error("Telegram trial account lookup failed", error.message);
      return null;
    }
    return data;
  };
  const trialIsActive = (account: any, chatId?: number | string) =>
    Boolean(account?.phone_verified_at && account?.trial_expires_at &&
      Date.parse(String(account.trial_expires_at)) > Date.now() &&
      (chatId === undefined || String(account.chat_id) === String(chatId)));
  const trialExpiryLabel = (expiresAt: string) => new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "full", timeStyle: "short", timeZone: "Asia/Tehran",
  }).format(new Date(expiresAt));

  const getActiveAccessGrant = async (userId: string) => {
    if (!/^\d+$/.test(userId)) return null;
    const { data, error } = await db.from("telegram_access_grants")
      .select("id,chat_id,expires_at")
      .eq("telegram_user_id", userId).eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: false }).limit(1).maybeSingle();
    if (error) {
      console.error("Telegram timed access lookup failed", error.message);
      return null;
    }
    return data;
  };
  const accessGrantIsActive = (grant: any, chatId?: number | string) =>
    Boolean(grant?.expires_at && Date.parse(String(grant.expires_at)) > Date.now() &&
      (chatId === undefined || String(grant.chat_id) === String(chatId)));
  const sendWebAccountPanel = async (chatId: number | string) => {
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "پنل امن حساب به شناسهٔ همین حساب تلگرام متصل است. برای مشاهدهٔ فعالیت‌ها یا درخواست دسترسی یک‌ساعته، دکمهٔ زیر را بزنید.",
      reply_markup: { inline_keyboard: [[{
        text: "👤 باز کردن پنل حساب",
        web_app: { url: "https://amirrivazak66-beep.github.io/newsroom/account.html" },
      }]] },
      disable_web_page_preview: true,
    });
  };
  const sendTrialConsent = async (chatId: number | string, source: "site" | "telegram") => {
    const consentText = "برای فعال‌سازی یک روز استفادهٔ آزمایشی، نام نمایشی تلگرام و شماره‌ای را که با دکمهٔ تلگرام به اشتراک می‌گذارید ثبت می‌کنیم. شمارهٔ خام ذخیره نمی‌شود؛ فقط اثر انگشت رمزنگاری‌شدهٔ آن برای جلوگیری از فعال‌سازی تکراری نگه داشته می‌شود. دورهٔ ۲۴ساعته پس از تأیید شماره آغاز می‌شود. با ادامه، با این ثبت اطلاعات موافقت می‌کنید.";
    const sent = await telegram("sendMessage", {
      chat_id: chatId,
      text: consentText,
      reply_markup: { inline_keyboard: [[{ text: "✅ موافقم و ادامه می‌دهم", callback_data: "register:consent:" + source }]] },
      disable_web_page_preview: true,
    });
    if (sent.response.ok && sent.result?.ok) {
      console.log("Telegram trial consent prompt delivered", { source, fallback: false });
      return;
    }
    const fallbackConsent = source === "site" ? "✅ موافقم و ادامه می‌دهم (سایت)" : "✅ موافقم و ادامه می‌دهم";
    const fallback = await telegram("sendMessage", {
      chat_id: chatId,
      text: consentText + "\n\nاگر دکمهٔ تأیید بالای صفحه کار نکرد، دکمهٔ پایین را بزنید.",
      reply_markup: { keyboard: [[{ text: fallbackConsent }]], resize_keyboard: true, one_time_keyboard: true },
      disable_web_page_preview: true,
    });
    console.log("Telegram trial consent fallback result", { source, ok: fallback.response.ok && fallback.result?.ok === true });
  };
  const sendTrialContactRequest = async (chatId: number | string) => {
    const sent = await telegram("sendMessage", {
      chat_id: chatId,
      text: "برای احراز هویت و فعال‌کردن دورهٔ یک‌روزه، دکمهٔ زیر را بزنید تا شمارهٔ خودتان را از طریق تلگرام تأیید کنید.",
      reply_markup: {
        keyboard: [[{ text: "📱 تأیید شماره و فعال‌سازی آزمایشی", request_contact: true }]],
        resize_keyboard: true, one_time_keyboard: true, input_field_placeholder: "شماره را با دکمهٔ تلگرام تأیید کنید",
      },
    });
    console.log("Telegram contact request result", { ok: sent.response.ok && sent.result?.ok === true });
  };
  const phoneFingerprint = async (phone: string) => {
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(serviceKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(phone));
    return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  };
  const offerPosterChoice = async (itemId:string,chatId:number|string,token:string) => {
    const {data:item,error}=await db.from('news_items').select('video_file_id,image_url,original_image_url,instagram_mode,instagram_media,instagram_import_id').eq('id',itemId).eq('telegram_chat_id',chatId).eq('published',false).neq('review_status','rejected').maybeSingle();
    if(error||!item)throw new Error('poster_choice_story_unavailable');
    const tablePhoto=adminIds.includes(String(chatId))&&!isVideoCoverItem(item)&&!item.instagram_import_id&&Boolean(item.original_image_url||item.image_url);
    return telegram('sendMessage',{chat_id:chatId,text:posterChoiceText(item)+(tablePhoto?'\n\n🧾 عکس متنی / جدول: نمایش کامل عکس بدون برش یا پوشاندن نوشته.':''),reply_markup:posterChoiceMarkup(itemId,token,isVideoCoverItem(item),tablePhoto)});
  };
  const processStoryPreview = async (itemId: string, chatId: number | string) => {
    const {data:choiceItem,error:choiceReadError}=await db.from("news_items").select("poster_style,poster_choice_token").eq("id",itemId).maybeSingle();
    if(choiceReadError||!choiceItem){await telegram("sendMessage",{chat_id:chatId,text:"خواندن وضعیت انتخاب پوستر انجام نشد."});return;}
    if(choiceItem.poster_style==='pending'){await offerPosterChoice(itemId,chatId,choiceItem.poster_choice_token);return;}

    const { data: queued, error } = await db.rpc("enqueue_radin_preview", { p_item_id: itemId, p_chat_id: chatId });
    if (error || queued !== true) {
      await telegram("sendMessage", { chat_id: chatId, text: "ثبت در صف آماده‌سازی ناموفق بود؛ خبر ذخیره شده است.",
        reply_markup: { inline_keyboard: [[{ text: "🔄 تلاش دوباره", callback_data: "designposter:" + itemId }]] } });
      return;
    }
    EdgeRuntime.waitUntil(fetch(supabaseUrl + "/functions/v1/radin-preview-queue", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + serviceKey,
        "x-radin-telegram-secret": webhookSecret }, body: "{}", signal: AbortSignal.timeout(15000),
    }).then(response => { if (!response.ok) console.error("Preview wake-up failed", response.status); })
      .catch(() => console.error("Preview wake-up failed; cron will retry")));
  };
  const getBotQueueCounts = async () => {
    const base = () => db.from("news_items").select("id", { count: "exact", head: true })
      .eq("published", false).in("source_type", ["telegram", "website", "instagram"]).neq("review_status", "rejected");
    const [allResult, scheduledResult, nextResult] = await Promise.all([
      base(),
      base().not("scheduled_at", "is", null),
      db.from("news_items").select("scheduled_at").eq("published", false).not("scheduled_at", "is", null)
        .order("scheduled_at", { ascending: true }).limit(1).maybeSingle(),
    ]);
    return {
      total: allResult.count || 0,
      scheduled: scheduledResult.count || 0,
      waiting: Math.max(0, (allResult.count || 0) - (scheduledResult.count || 0)),
      nextAt: nextResult.data?.scheduled_at || null,
      error: allResult.error || scheduledResult.error || nextResult.error,
    };
  };

  const showAiUsage = async (chatId: number | string, messageId: number) => {
    const {data:report,error}=await db.rpc('ai_cost_report',aiCostRange());
    const text=error||!report?'خواندن گزارش هزینه‌ها انجام نشد؛ دوباره تلاش کنید.':formatAiCostReport(report);
    await telegram('editMessageText',{chat_id:chatId,message_id:messageId,text:text.slice(0,3900),reply_markup:{inline_keyboard:[[{text:'🔄 تازه‌سازی هزینه‌ها',callback_data:'botusage:month'},{text:'↩️ تنظیمات ربات',callback_data:'botsettings:refresh'}]]},disable_web_page_preview:true});
  };

  const botEventLabels: Record<string,string> = {
    received:"خبر دریافت شد", graphic_ready:"پوستر آماده شد", preview_sent:"پیش‌نمایش ارسال شد",
    scheduled:"زمان‌بندی شد", schedule_reordered:"ترتیب صف تغییر کرد", schedule_cancelled:"از صف خارج شد",
    caption_edited:"کپشن ویرایش شد", headline_edited:"تیتر ویرایش شد", published:"منتشر شد",
    rejected:"رد شد", settings_changed:"تنظیمات تغییر کرد", duplicate_detected:"خبر تکراری شناسایی شد",
    graphic_failed:"خطای ساخت پوستر", publish_failed:"خطای انتشار", manual_retry:"تلاش مجدد",
    graphic_regenerated:"پوستر بازتولید شد",
  };
  const showBotActivity = async (chatId: number|string, messageId: number) => {
    const {data: events,error}=await db.from("bot_activity").select("event_type,item_id,actor,details,created_at")
      .order("created_at",{ascending:false}).limit(12);
    if(error){await telegram("editMessageText",{chat_id:chatId,message_id:messageId,text:"خواندن گزارش فعالیت ناموفق بود."});return;}
    const ids=[...new Set((events||[]).map((e:any)=>e.item_id).filter(Boolean))];
    const {data: items}=ids.length?await db.from("news_items").select("id,title,rewritten_title").in("id",ids):{data:[]};
    const titles=new Map((items||[]).map((x:any)=>[x.id,x.rewritten_title||x.title||"خبر"]));
    const rows=(events||[]).map((e:any)=>{
      const date=new Intl.DateTimeFormat("fa-IR",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Tehran"}).format(new Date(e.created_at));
      const title=titles.get(e.item_id)||e.details?.title||"";
      const reason=e.details?.reason||e.details?.headline||"";
      return "• "+(botEventLabels[e.event_type]||e.event_type)+(title?" — "+String(title).slice(0,100):"")+(reason?"\n  "+String(reason).slice(0,130):"")+"\n  "+date;
    });
    const text=["📜 فعالیت‌های اخیر ربات","",...(rows.length?rows:["هنوز فعالیتی ثبت نشده است."])].join("\n").slice(0,3900);
    await telegram("editMessageText",{chat_id:chatId,message_id:messageId,text,reply_markup:{inline_keyboard:[
      [{text:"🔄 تازه‌سازی",callback_data:"botactivity:refresh"},{text:"↩️ تنظیمات ربات",callback_data:"botsettings:refresh"}],
    ]},disable_web_page_preview:true});
  };
  const showBotErrors = async (chatId: number|string, messageId: number) => {
    const {data: events,error}=await db.from("bot_activity").select("event_type,item_id,details,created_at")
      .in("event_type",["graphic_failed","publish_failed"]).order("created_at",{ascending:false}).limit(8);
    if(error){await telegram("editMessageText",{chat_id:chatId,message_id:messageId,text:"خواندن خطاهای اخیر ناموفق بود."});return;}
    const ids=[...new Set((events||[]).map((e:any)=>e.item_id).filter(Boolean))];
    const {data: items}=ids.length?await db.from("news_items").select("id,title,rewritten_title,published,review_status,graphic_image_url").in("id",ids):{data:[]};
    const itemMap=new Map((items||[]).map((x:any)=>[x.id,x]));
    const keyboard:any[][]=[];
    const lines=["🚨 خطاهای اخیر ربات",""];
    for(const e of events||[]){
      const item=itemMap.get(e.item_id);
      const date=new Intl.DateTimeFormat("fa-IR",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Tehran"}).format(new Date(e.created_at));
      lines.push("• "+(e.event_type==="graphic_failed"?"ساخت پوستر":"انتشار")+" — "+String(item?.rewritten_title||item?.title||"خبر حذف‌شده").slice(0,90));
      lines.push("  "+String(e.details?.reason||"علت ثبت نشده").slice(0,180)+"\n  "+date);
      if(item&&!item.published&&item.review_status!=="rejected"){
        const action=e.event_type==="graphic_failed"?"graphic":"publish";
        keyboard.push([{text:action==="graphic"?"🔄 تلاش مجدد ساخت پوستر":"🔄 تلاش مجدد انتشار",callback_data:"boterrors:retry:"+item.id+":"+action}]);
      }
    }
    if(!events?.length)lines.push("خطای ثبت‌شده‌ای وجود ندارد.");
    keyboard.push([{text:"🔄 تازه‌سازی",callback_data:"boterrors:refresh"},{text:"↩️ تنظیمات ربات",callback_data:"botsettings:refresh"}]);
    await telegram("editMessageText",{chat_id:chatId,message_id:messageId,text:lines.join("\n").slice(0,3900),reply_markup:{inline_keyboard:keyboard},disable_web_page_preview:true});
  };
  const showBotSettings = async (chatId: number | string, messageId?: number) => {
    const [{ data: settings, error }, counts] = await Promise.all([
      db.from("bot_settings").select("channel_username,auto_publish,schedule_interval_minutes,queue_limit")
        .eq("id", "main").maybeSingle(),
      getBotQueueCounts(),
    ]);
    if (error || !settings || counts.error) {
      await telegram("sendMessage", { chat_id: chatId, text: "خواندن تنظیمات ربات یا صف ناموفق بود. کمی بعد دوباره تلاش کنید." });
      return;
    }
    const auto = settings.auto_publish === true;
    const nextTime = counts.nextAt ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(counts.nextAt)) : "ندارد";
    const panelText = [
      "⚙️ تنظیمات ربات خبر رادین",
      "",
      "📣 کانال مقصد: " + String(settings.channel_username || "@radinnews"),
      "📬 پست‌های در صف: " + counts.total + " | زمان‌بندی‌شده: " + counts.scheduled + " | بدون زمان: " + counts.waiting,
      "⏭ زمان ارسال بعدی: " + nextTime,
      "🕒 فاصلهٔ ارسال: هر " + settings.schedule_interval_minutes + " دقیقه",
      "📦 سقف چیدن صف در هر نوبت: " + settings.queue_limit + " پست",
      "🤖 ارسال خودکار: " + (auto ? "روشن" : "خاموش"),
      "✅ خبرهای زمان‌دار فقط با فعال‌بودن ارسال خودکار منتشر می‌شوند.",
      "برای تغییر کانال از دستور /channel @username استفاده کنید.",
    ].join("\n");
    const reply_markup = { inline_keyboard: [
      [{ text: auto ? "⏸ خاموش‌کردن ارسال خودکار" : "▶️ روشن‌کردن ارسال خودکار", callback_data: "botsettings:auto" }],
      [{ text: "🕒 تنظیم فاصلهٔ زمان‌بندی", callback_data: "botsettings:schedule" }],
      [{ text: "📦 تنظیم تعداد صف", callback_data: "botsettings:queue" }],
      [{ text: "📋 مشاهده و مدیریت صف زمان‌بندی", callback_data: "botqueue:refresh" }],
      [{ text: "💳 هزینهٔ کارهای AI", callback_data: "botusage:month" }],
      [{text:"💰 بودجه و سهمیه دستیارها",callback_data:"botbudget:show"}],
      [{ text: "🚨 خطاهای اخیر", callback_data: "boterrors:refresh" }, { text: "📜 گزارش فعالیت", callback_data: "botactivity:refresh" }],
      [{ text: "📨 چیدن صف خبرهای آماده", callback_data: "botsettings:fill_queue" }],
      [{ text: "📣 راهنمای تغییر کانال", callback_data: "botsettings:channel" }],
      [{ text: "🔄 تازه‌سازی", callback_data: "botsettings:refresh" }],
    ] };
    if (messageId) {
      await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: panelText, reply_markup, disable_web_page_preview: true });
    } else {
      await telegram("sendMessage", { chat_id: chatId, text: panelText, reply_markup, disable_web_page_preview: true });
    }
  };

  const showScheduleSettings = async (chatId: number | string, messageId: number, userId: string) => {
    const { data: settings, error } = await db.from("bot_settings")
      .select("schedule_interval_minutes").eq("id", "main").maybeSingle();
    if (error || !settings) {
      await telegram("sendMessage", { chat_id: chatId, text: "خواندن زمان‌بندی ناموفق بود." });
      return;
    }
    const current = Number(settings.schedule_interval_minutes || 60);
    const panelText = [
      "🕒 تنظیم زمان‌بندی ارسال",
      "",
      "فاصلهٔ فعلی بین دو پست: " + current + " دقیقه",
      "با «چیدن صف خبرهای آماده»، خبرها از فاصلهٔ انتخاب‌شده به بعد با همین فاصله پشت‌سرهم زمان‌بندی می‌شوند.",
      "زمان‌ها بر اساس منطقهٔ زمانی تهران هستند.",
    ].join("\n");
    const intervals = [15, 30, 60, 120];
    const keyboard = intervals.map(minutes => [{
      text: (minutes === current ? "✅ " : "") + minutes + " دقیقه",
      callback_data: "botsettings:interval:" + minutes,
    }]);
    keyboard.push([{ text: "↩️ بازگشت به تنظیمات ربات", callback_data: "botsettings:refresh" }]);
    await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: panelText, reply_markup: { inline_keyboard: keyboard } });
  };

  const showQueueSettings = async (chatId: number | string, messageId: number) => {
    const { data: settings, error } = await db.from("bot_settings")
      .select("queue_limit").eq("id", "main").maybeSingle();
    if (error || !settings) {
      await telegram("sendMessage", { chat_id: chatId, text: "خواندن تعداد صف ناموفق بود." });
      return;
    }
    const current = Number(settings.queue_limit || 10);
    const panelText = [
      "📦 تنظیم تعداد پست‌های صف",
      "",
      "در هر بار «چیدن صف خبرهای آماده»، حداکثر " + current + " خبر آماده زمان‌بندی می‌شود.",
      "تعداد خبرهای فعلی در صف و زمان‌دار در صفحهٔ اصلی /settings دیده می‌شود.",
    ].join("\n");
    const limits = [5, 10, 20, 30];
    const keyboard = limits.map(limit => [{
      text: (limit === current ? "✅ " : "") + limit + " پست",
      callback_data: "botsettings:queue_limit:" + limit,
    }]);
    keyboard.push([{ text: "📨 چیدن صف خبرهای آماده", callback_data: "botsettings:fill_queue" }]);
    keyboard.push([{ text: "↩️ بازگشت به تنظیمات ربات", callback_data: "botsettings:refresh" }]);
    await telegram("editMessageText", { chat_id: chatId, message_id: messageId, text: panelText, reply_markup: { inline_keyboard: keyboard } });
  };

  const showScheduledQueue = async (chatId: number | string, messageId?: number) => {
    const [{data:items,error},{data:waiting,error:waitingError},{data:readyWaiting,error:readyError},{data:uncertain,error:uncertainError}] = await Promise.all([
db.from("news_items")
      .select("id,title,rewritten_title,scheduled_at,review_status,editorial_revision,publication_state,manual_schedule")
      .eq("published", false).in("telegram_chat_id",requestIsOwner?adminIds:[String(chatId)]).is("telegram_message_id", null).not("scheduled_at", "is", null).not("publication_state", "in", "(sent,blocked)")
      .order("scheduled_at", { ascending: true }).limit(8),
db.from("radin_preview_jobs")
      .select("item_id,state,news_items!inner(title,rewritten_title,published,publication_state)").in("state", ["queued", "processing", "failed"])
      .in("news_items.telegram_chat_id",requestIsOwner?adminIds:[String(chatId)]).eq("news_items.published", false).neq("news_items.review_status", "rejected").is("news_items.telegram_message_id", null).eq("news_items.publication_state", "idle")
      .order("requested_at", { ascending: false }).limit(8),
db.from("news_items")
      .select("id,title,rewritten_title,editorial_revision").eq("published", false).is("telegram_message_id", null).eq("review_status", "pending").is("scheduled_at", null)
      .eq("publication_state", "idle")
      .in("source_type", ["telegram", "website", "instagram"]).in("telegram_chat_id",requestIsOwner?adminIds:[String(chatId)])
      .not("graphic_image_url", "is", null).not("telegram_preview_message_id", "is", null)
      .order("created_at", { ascending: false }).limit(5),
db.from("news_items").select("id,title,rewritten_title,publication_state").eq("published",false).eq("publication_state","unknown").in("telegram_chat_id",requestIsOwner?adminIds:[String(chatId)]).order("updated_at",{ascending:false}).limit(5)
    ]);
    if (error||waitingError||readyError||uncertainError) {
      await telegram("sendMessage", { chat_id: chatId, text: "خواندن صف زمان‌بندی ناموفق بود." });
      return;
    }
    const list = items || [];
    const lines = ["📋 صف ارسال زمان‌بندی‌شده", "به‌روزرسانی: " + new Intl.DateTimeFormat("fa-IR",{timeStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date()), ""];
    const keyboard: any[] = [];
    list.forEach((item: any, index: number) => {
      const title = String(item.rewritten_title || item.title || "خبر بدون عنوان").replace(/\s+/g, " ").slice(0, 95);
      const when = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.scheduled_at));
      lines.push((index + 1) + ") " + when + " — " + title);
      const actions: any[] = [];
      const shortTitle=title.slice(0,42);
      actions.push({ text: "⚡ انتشار: " + shortTitle, callback_data: "botqueue:publish:" + item.id + ":" + Number(item.editorial_revision || 1) });
      actions.push({ text: "لغو: " + shortTitle, callback_data: (item.manual_schedule?"ns:cancel:":"botqueue:cancel:") + item.id + (item.manual_schedule?":"+Number(item.editorial_revision||1):"") });
      keyboard.push(actions);
      keyboard.push([{text:"📅 تاریخ و ساعت: "+shortTitle,callback_data:"ns:open:"+item.id+":"+Number(item.editorial_revision||1)}]);
    });
    if (!list.length) lines.push("صف زمان‌بندی‌شده خالی است.");

    if (waiting?.length) {
      lines.push("", "⏳ صف آماده‌سازی — جدیدترین خبر اول:");
      for (const job of waiting) {
        const status = job.state === "processing" ? "در حال ساخت" : job.state === "failed" ? "نیاز به تلاش مجدد" : "در انتظار ساخت";
        lines.push(status + " — " + String(job.news_items?.title || "خبر دریافتی").slice(0, 70));
        if (job.state === "failed") { const retryLabel=String(job.news_items?.rewritten_title || job.news_items?.title || "خبر").replace(/\s+/g," ").slice(0,42); keyboard.push([{ text: "🔄 تلاش دوباره: " + retryLabel, callback_data: "designposter:" + job.item_id }, { text: "لغو: " + retryLabel, callback_data: "botqueue:discard:" + job.item_id }]); }
      }
    }

    if (readyWaiting?.length) {
      lines.push("", "✅ آماده و منتظر روشن‌شدن صف یا ظرفیت:");
      for (const item of readyWaiting) {
        const title=String(item.rewritten_title||item.title||"خبر دریافتی").replace(/\s+/g," ").slice(0,70);
        lines.push("• "+title);
        keyboard.push([{text:"📅 تاریخ و ساعت: "+title.slice(0,38),callback_data:"ns:open:"+item.id+":"+Number(item.editorial_revision||1)}]);
        keyboard.push([{text:"⚡ انتشار فوری: "+title.slice(0,38),callback_data:"botqueue:publish:"+item.id+":"+Number(item.editorial_revision||1)},{text:"لغو: "+title.slice(0,38),callback_data:"botqueue:discard:"+item.id}]);
      }
    }
    if(uncertain?.length){lines.push("","⚠️ نیازمند بررسی نتیجهٔ ارسال در کانال — خودکار تکرار نمی‌شود:");for(const item of uncertain)lines.push("• "+String(item.rewritten_title||item.title||"خبر").slice(0,100));}
    lines.push("", "ترتیب خودکار بر اساس جدیدترین دریافت است؛ خبرهای نزدیک زمان انتشار جابه‌جا نمی‌شوند.");
    keyboard.push([{text:"📊 صف انتشار اینفوگرافیک‌ها",callback_data:"igf:queuehome"}]);
    keyboard.push([{ text: "🔄 تازه‌سازی", callback_data: "botqueue:refresh" }, { text: "↩️ تنظیمات ربات", callback_data: "botsettings:refresh" }]);
    const params: any = { chat_id: chatId, text: lines.join("\n").slice(0, 3900), reply_markup: { inline_keyboard: keyboard }, disable_web_page_preview: true };
    if (messageId) {
      const sent=await telegram("editMessageText", { ...params, message_id: messageId });if(sent?.result?.ok===false&&!String(sent.result.description||"").includes("message is not modified"))await telegram("sendMessage",params);
    } else {
      await telegram("sendMessage", params);
    }
  };

  const fillBotQueue = async (_userId: string) => {
    const { data: count, error } = await db.rpc("fill_radin_publish_queue", { p_admin_chat_ids: adminIds });
    return error ? { ok: false, message: "چیدن صف ناموفق بود؛ خبرها ذخیره هستند." }
      : { ok: true, count: count || 0, message: count ? "✅ " + count + " خبر آماده وارد صف شد؛ ترتیب خبرهای جدید از آخرین دریافت است."
        : "خبر آمادهٔ تازه‌ای وارد صف نشد؛ خبرهای در حال آماده‌سازی پس از تکمیل وارد صف می‌شوند." };
  };

  // Signed Telegram identity only; group messages cannot acquire staff privileges.
  const staffActor = String(update.callback_query?.from?.id ?? (update.message ?? update.edited_message)?.from?.id ?? "");
  const staffChat = update.callback_query?.message?.chat ?? (update.message ?? update.edited_message)?.chat;
  requestIsOwner = ownerIds.includes(staffActor) && staffChat?.type === "private" && String(staffChat?.id) === staffActor;
  if(await handleBudgetControls({db,telegram,answerCallback,update,ownerIds}))return json({ok:true});
  const assistantFlow = await handleAssistantFlow({db,telegram,answerCallback,update,ownerIds,invitationSecret:serviceKey});
  if(assistantFlow) return json({ok:true});
  let assistants: string[] = [];
  try { assistants = await activeAssistantIds(db); }
  catch { return json({ok:false,error:"staff_access_unavailable"},503); }
  adminIds = [...new Set([...ownerIds,...assistants])];
  const requestIsAssistant = !ownerIds.includes(staffActor) && assistants.includes(staffActor);
  if(requestIsAssistant){try{requestCanManageEconomicTemplate=await canManageEconomicTemplate(db,staffActor,ownerIds);}catch{requestCanManageEconomicTemplate=false;}}
  if(requestIsAssistant && (staffChat?.type !== "private" || String(staffChat?.id) !== staffActor)) return json({ok:true});
  const studioApi=async(payload:any)=>{const response=await fetch(supabaseUrl+'/functions/v1/radin-infographic-studio',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+serviceKey,'x-radin-telegram-secret':webhookSecret},body:JSON.stringify(payload),signal:AbortSignal.timeout(180000)});return response.json();};
  if(await collectInfographicAlbum({db,telegram,update,staffIds:adminIds,ownerIds}))return json({ok:true});
  if(await handleInfographicStudio({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds,api:studioApi,schedule:(p:any)=>EdgeRuntime.waitUntil(p),preparePublication:async(job:any,actor:string)=>{const r=await studioApi({actor:Number(actor),action:'queue_quote',id:job.id});if(r.error)throw Error(r.error);const q=r.queue;if(q.state==='draft'&&(q.image_url!==job.output_url||q.fingerprint!==job.fingerprint||q.caption!==job.output_caption+'\n\n📣 @RadinNews| khabarradin.ir'||Date.parse(q.job_stamp)!==Date.parse(job.updated_at)))throw Error('source_changed');return {text:q.state==='draft'?'✅ تأیید و افزودن اینفوگرافیک به صف انتشار':'📊 مشاهدهٔ صف اینفوگرافیک‌ها',callback_data:q.state==='draft'?'igf:enqueue:'+q.id:'igf:queuehome'};}}))return json({ok:true});
  if(await handlePlainVideoWatermark({db,telegram,answerCallback,update,ownerIds}))return json({ok:true});
  if(await handleManualNewsSchedule({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds}))return json({ok:true});
  if(await handleBotSupportCenter({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds}))return json({ok:true});
  if(await handleAssistantAiDashboard({db,telegram,answerCallback,update,ownerIds,isAssistant:requestIsAssistant}))return json({ok:true});
  if(requestIsAssistant && update.callback_query && !assistantCallbackAllowed(String(update.callback_query.data||""))){
    await answerCallback(String(update.callback_query.id),"این بخش فقط برای ادمین اصلی فعال است.");return json({ok:true});
  }
  if(await handleEconomicTemplate({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds,botToken,geminiKey:Deno.env.get("GEMINI_API_KEY")||"",aiFetch:guardedAiRequest,waitUntil:p=>EdgeRuntime.waitUntil(p)}))return json({ok:true});
  if(await handleInstagramProduction({db,telegram,answerCallback,update,staffIds:adminIds,botToken,waitUntil:p=>EdgeRuntime.waitUntil(p),deliverPreview:deliverEditorialPreview}))return json({ok:true});
  if(await handleInstagramBot({db,telegram,answerCallback,update,staffIds:adminIds,ownerIds,botToken,providerKey:Deno.env.get("APIFY_API_TOKEN")||"",waitUntil:p=>EdgeRuntime.waitUntil(p),offerPosterChoice,deliverPreview:deliverEditorialPreview}))return json({ok:true});
  const callback = update.callback_query;
  if (callback) {
    const userId = String(callback.from?.id ?? "");
    const data = String(callback.data ?? "");
    const consentMatch = data.match(/^register:consent:(site|telegram)$/);
    if (consentMatch) {
      const chat = callback.message?.chat;
      const chatId = chat?.id;
      if (adminIds.includes(userId)) {
        await answerCallback(String(callback.id), "حساب مدیر نیازی به ثبت‌نام آزمایشی ندارد.");
        return json({ ok: true });
      }
      if (!chatId || chat?.type !== "private" || String(chatId) !== userId) {
        await answerCallback(String(callback.id), "ثبت‌نام فقط در گفت‌وگوی خصوصی با ربات انجام می‌شود.");
        return json({ ok: true });
      }
      const existingAccount = await getTrialAccount(userId);
      if (existingAccount?.phone_verified_at) {
        await answerCallback(String(callback.id), "برای این حساب قبلاً دورهٔ آزمایشی فعال شده است.");
        const status = trialIsActive(existingAccount, chatId)
          ? "⏱ دورهٔ آزمایشی شما فعال است و تا " + trialExpiryLabel(String(existingAccount.trial_expires_at)) + " ادامه دارد."
          : "⏳ دورهٔ آزمایشی این حساب قبلاً استفاده شده و امکان فعال‌سازی دوباره ندارد.";
        await telegram("sendMessage", { chat_id: chatId, text: status });
        return json({ ok: true });
      }
      const registration = {
        telegram_user_id: Number(userId), chat_id: Number(chatId),
        first_name: String(callback.from?.first_name || "").slice(0, 128) || null,
        last_name: String(callback.from?.last_name || "").slice(0, 128) || null,
        username: String(callback.from?.username || "").slice(0, 64) || null,
        registration_source: consentMatch[1],
        consent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      const saveResult = existingAccount
        ? await db.from("telegram_trial_accounts").update(registration)
            .eq("telegram_user_id", Number(userId)).is("phone_verified_at", null)
        : await db.from("telegram_trial_accounts").insert(registration);
      if (saveResult.error) {
        console.error("Telegram trial consent could not be stored", saveResult.error.message);
        await answerCallback(String(callback.id), "ثبت موافقت انجام نشد؛ چند لحظه بعد دوباره تلاش کنید.");
        return json({ ok: true });
      }
      await answerCallback(String(callback.id), "موافقت ثبت شد.");
      await sendTrialContactRequest(chatId);
      return json({ ok: true });
    }
    const isAdminCallback = adminIds.includes(userId);
    if(data.startsWith("infopub:")){
      const publicationId=data.slice("infopub:".length),chat=callback.message?.chat;
      if(!isAdminCallback||chat?.type!=="private"||String(chat.id)!==userId||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(publicationId)){
        await answerCallback(String(callback.id),"انتشار اینفوگرافیک فقط برای ادمین مجاز در گفت‌وگوی خصوصی فعال است.");return json({ok:true});
      }
      await answerCallback(String(callback.id),"در حال بررسی و انتشار اینفوگرافیک...");
      const publishTask=(async()=>{
        const result=await publishInfographic({db,telegram,publicationId,projectUrl:supabaseUrl});
        await telegram("sendMessage",{chat_id:chat.id,text:result.message});
        if(result.status==="sent")await telegram("editMessageReplyMarkup",{chat_id:chat.id,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
      })().catch(()=>console.error("infographic_publication_task_failed"));
      if(typeof EdgeRuntime!=="undefined"&&typeof EdgeRuntime.waitUntil==="function"){EdgeRuntime.waitUntil(publishTask);return json({ok:true,accepted:true});}
      await publishTask;return json({ok:true});
    }
    const callbackAccount = isAdminCallback ? null : await getTrialAccount(userId);
    const callbackTrialActive = trialIsActive(callbackAccount, callback.message?.chat?.id);
    if (!isAdminCallback) {
      const chat = callback.message?.chat;
      const itemMatch = data.match(/^(?:processnews:([0-9a-f-]{36}):(ar|en|none)|designposter:([0-9a-f-]{36})|ecoheadline:([0-9a-f-]{36}):\d+|insta:export:([0-9a-f-]{36})(?::[012ci])?|regenerate:([0-9a-f-]{36})(?::(?:economic|creative))?|pstyle:([0-9a-f-]{36}):[ect]:[a-f0-9]{12}|tcover:([0-9a-f-]{36}):[st]:\d+|edit:(?:headline|caption|graphic):([0-9a-f-]{36}))$/i);
      const itemId = itemMatch?.slice(1).find(Boolean);
      if (!callbackTrialActive || chat?.type !== "private" || String(chat?.id || "") !== userId || !itemId) {
        await answerCallback(String(callback.id), "این عملیات فقط برای کاربر ثبت‌نام‌شده و در دورهٔ آزمایشی فعال است.");
        return json({ ok: true });
      }
      try{await loadTrialBrand(db,String(chat.id),[]);}catch{await answerCallback(String(callback.id),"ابتدا برند اختصاصی خود را با /brand تنظیم کنید.");return json({ok:true});}
      const { data: ownedItem, error: ownershipError } = await db.from("news_items")
        .select("id").eq("id", itemId).eq("telegram_chat_id", Number(chat.id)).maybeSingle();
      if (ownershipError || !ownedItem) {
        await answerCallback(String(callback.id), "این خبر به حساب شما تعلق ندارد.");
        return json({ ok: true });
      }
    }
    const textTableChange=data.match(/^tcover:([0-9a-f-]{36}):([st]):(\d{1,9})$/i);
    if(textTableChange){
      const chat=callback.message?.chat;
      if(!isAdminCallback||chat?.type!=="private"||String(chat.id)!==userId){await answerCallback(String(callback.id),"این گزینه فقط در پیش‌نمایش خصوصی خبر خودتان در دسترس است.");return json({ok:true});}
      const {data:chosen,error}=await db.rpc("choose_radin_text_table",{p_item_id:textTableChange[1],p_actor:Number(userId),p_token:null,p_revision:Number(textTableChange[3]),p_layout:textTableChange[2]==="t"?"text_table":"standard"});
      if(error||chosen!==true){await answerCallback(String(callback.id),"این کارت قدیمی است یا خبر در حال پردازش است.");return json({ok:true});}
      await answerCallback(String(callback.id),"پیش‌نمایش جدید در صف ساخت قرار گرفت.");
      EdgeRuntime.waitUntil(fetch(supabaseUrl+"/functions/v1/radin-preview-queue",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+serviceKey,"x-radin-telegram-secret":webhookSecret},body:"{}",signal:AbortSignal.timeout(15000)}).catch(()=>console.error("Table poster wake-up failed; cron will process it")));
      return json({ok:true});
    }
    const posterChoice=parsePosterChoice(data);
    if(posterChoice){
      const chat=callback.message?.chat;
      if(chat?.type!=="private"||String(chat.id)!==userId){await answerCallback(String(callback.id),"انتخاب پوستر فقط در گفت‌وگوی خصوصی خودتان مجاز است.");return json({ok:true});}
      if(posterChoice.textTable&&!isAdminCallback){await answerCallback(String(callback.id),"این گزینه برای این حساب فعال نیست.");return json({ok:true});}
      // Economic preview is private; only queueing/publishing requires a
      // complete scan. Continue checking before a paid creative job.
      await answerCallback(String(callback.id),posterChoice.style==="economic"?"در حال آماده‌سازی کاور اقتصادی...":"در حال بررسی لوگوی رسانه...");
      EdgeRuntime.waitUntil((async()=>{
      const reply=async(text:string)=>telegram("sendMessage",{chat_id:chat.id,text});
      if(posterChoice.style!=="economic"){
        const logo=await inspectTelegramPublicationLogo(db,posterChoice.itemId,{actor:userId,includeOutput:false});
        if(logo.decision!=="clear"){await reply(logoGateMessage(logo));return;}
      }
      const {data:chosen,error:choiceError}=posterChoice.textTable
        ?await db.rpc("choose_radin_text_table",{p_item_id:posterChoice.itemId,p_actor:Number(userId),p_token:posterChoice.token,p_revision:null,p_layout:"text_table"})
        :await db.rpc("choose_radin_poster",{p_item_id:posterChoice.itemId,p_actor:Number(userId),p_token:posterChoice.token,p_style:posterChoice.style});
      if(choiceError||(posterChoice.textTable?chosen!==true:chosen?.selected!==true)){await reply("این کارت قدیمی است یا انتخاب قبلاً ثبت شده؛ از کارت تازه استفاده کنید.");return;}
      await reply(posterChoice.textTable?"پوستر عکس متنی / جدول در صف ساخت قرار گرفت.":posterChoice.style==='economic'?"پوستر اقتصادی در صف ساخت قرار گرفت.":"طراحی خلاقانهٔ پولی در صف قرار گرفت.");
      await telegram("editMessageReplyMarkup",{chat_id:chat.id,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
      EdgeRuntime.waitUntil(fetch(supabaseUrl+"/functions/v1/radin-preview-queue",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+serviceKey,"x-radin-telegram-secret":webhookSecret},body:"{}",signal:AbortSignal.timeout(15000)}).catch(()=>console.error("Selected poster wake-up failed; cron will process it")));
      })().catch(()=>console.error("poster_logo_check_failed")));
      return json({ok:true});
    }
    const processChoice=data.match(/^processnews:([0-9a-f-]{36}):(ar|en|none)$/i);
    if(processChoice){
      const [,itemId,language]=processChoice;
      const chatId=callback.message?.chat?.id;
      await answerCallback(String(callback.id),"زبان ثبت شد؛ ابتدا متن آماده می‌شود.");
      await telegram("editMessageReplyMarkup",{chat_id:chatId,message_id:callback.message?.message_id,reply_markup:{inline_keyboard:[]}});
      const {error:optionError}=await db.from("news_items").update({telegram_translation_language:language==="none"?null:language,telegram_generate_graphic:true,telegram_preview_message_id:null}).eq("id",itemId).eq("published",false);
      if(optionError){await telegram("sendMessage",{chat_id:chatId,text:"ذخیره زبان ناموفق بود؛ خبر را دوباره فوروارد کنید."});return json({ok:true});}
      await processStoryPreview(itemId,chatId);
      return json({ok:true});
    }

    const economicTitleFailure=(error:unknown)=>["economic_gemini_busy","economic_gemini_timeout","economic_gemini_unavailable"].includes(String(error));
    const savedNewsHeadline=(title:unknown)=>{
      const t=String(title||"").split(/\r?\n|\\n/u)[0].replace(/^https?:\/\/\S+|\s*https?:\/\/\S+/giu,"").replace(/^[^\p{L}\p{N}]+|[:؛،.!\s]+$/gu,"").replace(/\s+/gu," ").trim();
      return t.length>=8&&t.length<=52&&/[\p{L}]/u.test(t)&&!/(?:^|\s)(?:و|یا|که|از|به|در|درباره|برای)$/u.test(t)?t:"";
    };
    const econRecovery=async (id:string)=>{
      const chat=callback.message?.chat;
      if(chat?.type!=="private"||String(chat.id)!==String(userId))return null;
      const [story,job]=await Promise.all([
        db.from("news_items").select("id,title,summary,editorial_revision,poster_style,telegram_headline_edited,graphic_image_url").eq("id",id).eq("telegram_chat_id",Number(chat.id)).eq("published",false).eq("publication_state","idle").neq("review_status","rejected").is("scheduled_at",null).maybeSingle(),
        db.from("radin_preview_jobs").select("state,last_error").eq("item_id",id).eq("chat_id",Number(chat.id)).maybeSingle(),
      ]);
      const n=story.data;
      if(story.error||job.error||!n||n.poster_style!=="economic"||n.telegram_headline_edited||n.graphic_image_url||job.data?.state!=="failed"||!economicTitleFailure(job.data?.last_error))return null;
      return n;
    };
    const savedHeadlineClick=data.match(/^ecoheadline:([0-9a-f-]{36}):(\d+)$/i);
    if(savedHeadlineClick){
      const chat=callback.message?.chat;
      const n=await econRecovery(savedHeadlineClick[1]);
      const title=savedNewsHeadline(n?.title);
      if(!n||!title||String(n.editorial_revision)!==savedHeadlineClick[2]){
        await answerCallback(String(callback.id),"این انتخاب دیگر معتبر نیست؛ گزینه‌های خبر را دوباره باز کنید.");return json({ok:true});
      }
      const updated=await db.from("news_items").update({rewritten_title:title,telegram_headline_edited:true,telegram_generate_graphic:true,updated_at:new Date().toISOString()})
        .eq("id",n.id).eq("telegram_chat_id",Number(chat.id)).eq("editorial_revision",n.editorial_revision).eq("title",n.title)
        .eq("poster_style","economic").eq("published",false).eq("publication_state","idle").neq("review_status","rejected").is("scheduled_at",null)
        .is("graphic_image_url",null).or("telegram_headline_edited.is.null,telegram_headline_edited.eq.false").select("id").maybeSingle();
      if(updated.error||!updated.data){await answerCallback(String(callback.id),"نسخهٔ خبر تغییر کرده؛ چیزی ساخته نشد.");return json({ok:true});}
      await answerCallback(String(callback.id),"کاور با تیتر همین خبر در حال آماده‌سازی است.");
      await processStoryPreview(n.id,chat.id);
      return json({ok:true});
    }
    const designChoice=data.match(/^designposter:([0-9a-f-]{36})$/i);
    if(designChoice){
      const itemId=designChoice[1],chatId=callback.message?.chat?.id,messageId=callback.message?.message_id;
      const {data:item,error}=await db.from("news_items").select("id,published,review_status,telegram_chat_id").eq("id",itemId).maybeSingle();
      if(error||!item||item.published||item.review_status==="rejected"){await answerCallback(String(callback.id),"این خبر دیگر قابل طراحی نیست.");return json({ok:true});}

      const recover=await econRecovery(itemId);
      if(recover){
        const title=savedNewsHeadline(recover.title);
        const keyboard=[
          ...(title?[[{text:"استفاده از تیتر فعلی خبر",callback_data:"ecoheadline:"+itemId+":"+recover.editorial_revision}]]:[]),
          [{text:"وارد کردن تیتر",callback_data:"edit:headline:"+itemId}],
          [{text:"تلاش دوبارهٔ تیتر خودکار",callback_data:"regenerate:"+itemId+":economic"}],
        ];
        await answerCallback(String(callback.id),"راه ادامه را انتخاب کنید.");
        await telegram("sendMessage",{chat_id:chatId,text:"تیتر خودکار آماده نشد.\n\n"+headlineStoryLabel(recover)+"\n\nیکی از راه‌های زیر را برای همین خبر انتخاب کنید. تا تأیید شما چیزی منتشر نمی‌شود.",disable_web_page_preview:true,...(messageId?{reply_parameters:{message_id:messageId,allow_sending_without_reply:true}}:{}),reply_markup:{inline_keyboard:keyboard}});
        return json({ok:true});
      }
      await answerCallback(String(callback.id),"روش طراحی را انتخاب کنید.");
      const choiceToken=crypto.randomUUID().replace(/-/g,"").slice(0,12);
      await telegram("editMessageReplyMarkup",{chat_id:chatId,message_id:messageId,reply_markup:{inline_keyboard:[]}});
      const {error:resetChoiceError}=await db.from("news_items").update({poster_style:"pending",economic_image_layout:"standard",poster_choice_token:choiceToken,telegram_generate_graphic:true,telegram_preview_message_id:null,graphic_image_url:null,graphic_quality_status:null,graphic_quality_score:null,graphic_quality_notes:null,updated_at:new Date().toISOString()}).eq("id",itemId).eq("published",false);
      if(resetChoiceError){await telegram("sendMessage",{chat_id:chatId,text:"ثبت انتخاب طراحی انجام نشد؛ دوباره تلاش کنید."});return json({ok:true});}
      await offerPosterChoice(itemId,chatId,choiceToken);
      return json({ok:true});
    }
    if (data.startsWith("insta:export:")) {
      const itemMatch = data.match(/^insta:export:([0-9a-f-]{36})(?::([012ci]))?$/i);
      const chatId = callback.message?.chat?.id;
      if (!itemMatch || !chatId) {
        await answerCallback(String(callback.id), "درخواست بسته اینستاگرام معتبر نیست.");
        return json({ ok: true });
      }

      const itemId = itemMatch[1];
      if(requestIsAssistant){const own=await db.from("news_items").select("id").eq("id",itemId).eq("telegram_chat_id",userId).maybeSingle();if(own.error||!own.data){await answerCallback(String(callback.id),"این بسته فقط برای خبرهای خودتان در دسترس است.");return json({ok:true});}}
      if(!itemMatch[2]) {
        await answerCallback(String(callback.id), "روش طراحی کاور را انتخاب کنید.");
        await telegram("sendMessage",{chat_id:chatId,
          text:"کاور ریلز را چطور طراحی کنیم؟\n\nکاور قالبی: عکس خبر و تیتر در چیدمان آماده؛ بدون تولید تصویر پولی AI.\nکاور خلاقانه AI: طراحی کامل تصویر و تایپوگرافی با OpenAI؛ مصرف اعتبار طراحی دارد. تا انتخاب شما طراحی شروع نمی‌شود.",
          reply_markup:{inline_keyboard:[[{text:"کاور قالبی",callback_data:"insta:export:"+itemId+":0"}],[{text:"کاور خلاقانه AI",callback_data:"insta:export:"+itemId+":c"}]]}});
        return json({ok:true});
      }
      const infographic = itemMatch[2] === "i";
      const creative = itemMatch[2] === "c";
      // A deterministic primary-key insert makes repeated delivery of one Telegram callback harmless.
      // This runs after the existing authorization and item-ownership checks.
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("instagram/"+userId+"/"+callback.id+"/"+itemId+"/"+itemMatch[2])))).map(x=>x.toString(16).padStart(2,"0")).join("");
      const operationId = hash.slice(0,8)+"-"+hash.slice(8,12)+"-"+hash.slice(12,16)+"-"+hash.slice(16,20)+"-"+hash.slice(20,32);
      const {error: claimError} = await db.from("bot_activity").insert({id:operationId,event_type:"instagram_export_started",item_id:itemId,actor:"telegram:"+userId,details:{mode:infographic?"infographic":creative?"creative":"template",variant:creative||infographic?0:Number(itemMatch[2])}});
      if(claimError){
        if(claimError.code === "23505")return json({ok:true,duplicate:true});
        console.error("instagram_request_claim_failed");return json({ok:false,error:"request_not_recorded"},503);
      }
      await answerCallback(String(callback.id), infographic ? "در حال استخراج نکات و طراحی اینفوگرافیک..." : creative ? "در حال طراحی کاور خلاقانه AI..." : "در حال ساخت کاور ریلز ۹:۱۶...");
      const exportTask = (async () => {
      try {
        const exportResponse = await fetch(supabaseUrl + (infographic ? "/functions/v1/radin-infographic-export" : "/functions/v1/radin-instagram-export"), {
          method: "POST",
          headers: { "content-type": "application/json", "x-radin-telegram-secret": webhookSecret },
          body: JSON.stringify({ id: itemId, variant: creative || infographic ? 0 : Number(itemMatch[2]), mode: infographic ? "infographic" : creative ? "creative" : "template" }),
          signal: AbortSignal.timeout(180000),
        });
        const exported: any = await exportResponse.json().catch(() => ({}));
        if (!exportResponse.ok || !exported.ok) {
          throw new Error(String(exported.error || "ساخت فایل‌ها ناموفق بود."));
        }
        if (!String(exported.caption || "").trim()) throw new Error("کپشن آماده پیدا نشد.");

        const storageHost = new URL(supabaseUrl).host;
        const sendAssetDocument = async (assetUrlValue: unknown, baseName: string, label: string) => {
          let assetUrl: URL;
          try { assetUrl = new URL(String(assetUrlValue || "")); }
          catch { throw new Error("نشانی یکی از فایل‌های خروجی معتبر نیست."); }
          if (assetUrl.host !== storageHost || !assetUrl.pathname.includes("/storage/v1/object/public/radin-graphics/")) {
            throw new Error("فایل خروجی در فضای ذخیره‌سازی رادین پیدا نشد.");
          }
          const fileResponse = await fetch(assetUrl, { signal: AbortSignal.timeout(45000) });
          if (!fileResponse.ok) throw new Error("دریافت فایل خروجی ناموفق بود.");
          const imageType = (fileResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
          if (!["image/png", "image/jpeg", "image/webp"].includes(imageType)) {
            throw new Error("فرمت فایل خروجی پشتیبانی نمی‌شود.");
          }
          const bytes = new Uint8Array(await fileResponse.arrayBuffer());
          if (!bytes.length || bytes.length > 49 * 1024 * 1024) throw new Error("حجم فایل خروجی از حد ارسال تلگرام بیشتر است.");
          const extension = imageType === "image/jpeg" ? "jpg" : imageType === "image/webp" ? "webp" : "png";
          const form = new FormData();
          form.set("chat_id", String(chatId));
          form.set("document", new Blob([bytes], { type: imageType }), baseName + "." + extension);
          form.set("caption", label);
          const sent = await fetch("https://api.telegram.org/bot" + botToken + "/sendDocument", {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(60000),
          });
          const telegramResult: any = await sent.json().catch(() => ({}));
          if (!sent.ok || !telegramResult.ok) {
            throw new Error(String(telegramResult.description || "ارسال فایل به تلگرام ناموفق بود."));
          }
        };

        if(infographic)await sendAssetDocument(exported.infographic_url,"newsroom-infographic-1024x1536","اینفوگرافیک خلاقانه AI • 1024×1536 • طراحی مستقل از قالب ثابت");
        else await sendAssetDocument(exported.reel_cover_url, "newsroom-reels-cover-1080x1920", "کاور ریلز اینستاگرام • 1080×1920 • نسبت 9:16 • " + (creative ? "کاور خلاقانه AI" : ["ادیتوریال","قاب طلایی","تأکید تیتر"][Number(itemMatch[2])]));
        const infographicPublishRows:any[]=[];
        let infographicPublicationCaption:string|null=null;
        if(infographic && isAdminCallback){
          try{
            const publication=await prepareInfographicPublication({db,itemId,imageUrl:exported.infographic_url,projectUrl:supabaseUrl,actorId:userId,research:exported.research||null,captionBuilder:(item:any,channel:string)=>editorialCaption(canonicalEditorial(item),channel)});
            infographicPublicationCaption=publication.caption;
            infographicPublishRows.push([{text:publication.state==="sent"?"✅ اینفوگرافیک قبلاً منتشر شده":"📣 انتشار اینفوگرافیک در "+publication.channel_id,callback_data:"infopub:"+publication.id}]);
          }catch{await telegram("sendMessage",{chat_id:chatId,text:"فایل اینفوگرافیک آماده است، اما ثبت دکمهٔ انتشار انجام نشد؛ تنظیمات کانال را بررسی کنید و همین گزینهٔ ساخت اینفوگرافیک را دوباره بزنید؛ فایل ذخیره‌شده استفاده خواهد شد."});}
        }
        const captionSent = await telegram("sendMessage", {
          chat_id: chatId,
          text: (infographic?"متن همراه اینفوگرافیک؛ برای کپی:\n\n":"کپشن آماده ریلز؛ برای کپی:\n\n") + (infographicPublicationCaption||String(exported.caption).slice(0, 3000)),
          parse_mode:infographicPublicationCaption?"HTML":undefined,
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [...infographicPublishRows,[
            {text:"قالب ادیتوریال",callback_data:"insta:export:"+itemId+":0"},
            {text:"قاب طلایی",callback_data:"insta:export:"+itemId+":1"},
            {text:"تأکید تیتر",callback_data:"insta:export:"+itemId+":2"},
          ],[{text:"📊 اینفوگرافیک خلاقانه AI",callback_data:"insta:export:"+itemId+":i"}],[{text:"کاور خلاقانه AI",callback_data:"insta:export:"+itemId+":c"},{text:"انتخاب روش طراحی",callback_data:"insta:export:"+itemId}]] },
        });
        if (!captionSent.response.ok || !captionSent.result.ok) {
          throw new Error("ارسال کپشن به تلگرام ناموفق بود.");
        }
        await db.from("bot_activity").insert({
          event_type: infographic ? "infographic_prepared" : "instagram_assets_prepared",
          item_id: itemId,
          actor: "telegram:" + userId,
          details: { reel: infographic?"1024x1536":"1080x1920", template: infographic?"infographic_ai":creative ? "creative_ai" : Number(itemMatch[2]) },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "خطای نامشخص";
        console.error("Manual Instagram export failed", { itemId, error: message });
        await telegram("sendMessage", {
          chat_id: chatId,
          text: (infographic?"❌ ساخت یا ارسال اینفوگرافیک انجام نشد: ":"❌ آماده‌سازی یا ارسال بسته اینستاگرام ناموفق بود: ") + message.slice(0, 300),
          disable_web_page_preview: true,
        });
      }
      })();
      if(typeof EdgeRuntime !== "undefined" && typeof EdgeRuntime.waitUntil === "function") {
        EdgeRuntime.waitUntil(exportTask);
        return json({ok:true,accepted:true});
      }
      await exportTask;
      return json({ ok: true });
    }
    if (data.startsWith("boterrors:")) {
      const chat=callback.message?.chat?.id, messageId=callback.message?.message_id;
      if(data==="boterrors:refresh"){await answerCallback(String(callback.id));await showBotErrors(chat,messageId);return json({ok:true});}
      const match=data.match(/^boterrors:retry:([0-9a-f-]{36}):(graphic|publish)$/i);
      if(!match){await answerCallback(String(callback.id),"درخواست تلاش مجدد نامعتبر است.");return json({ok:true});}
      const [,itemId,action]=match;
      const {data:item}=await db.from("news_items").select("id,title,rewritten_title,published,review_status,graphic_image_url,telegram_chat_id").eq("id",itemId).maybeSingle();
      if(!item||item.published||item.review_status==="rejected"){await answerCallback(String(callback.id),"این خبر قابل تلاش مجدد نیست.");return json({ok:true});}
      if(action==="graphic"){
        const {error}=await db.from("news_items").update({graphic_image_url:null,graphic_quality_status:null,graphic_quality_score:null,graphic_quality_notes:null,review_status:"pending",updated_at:new Date().toISOString()}).eq("id",itemId).eq("published",false);
        if(error){await answerCallback(String(callback.id),"بازگرداندن خبر به صف ساخت ناموفق بود.");return json({ok:true});}
        await db.from("bot_activity").insert({event_type:"manual_retry",item_id:itemId,actor:"telegram:"+userId,details:{task:"graphic",title:item.rewritten_title||item.title}});
        await answerCallback(String(callback.id),"خبر برای ساخت دوباره در صف قرار گرفت.");
        await telegram("sendMessage",{chat_id:chat,text:"✅ خبر به صف ساخت پوستر برگشت. پردازش خودکار آن را برمی‌دارد و پیش‌نمایش را می‌فرستد."});
      }else{
        await answerCallback(String(callback.id),"در حال تلاش مجدد انتشار...");
        await deliverEditorialPreview(db,itemId,chat,botToken,true);
        await telegram("sendMessage",{chat_id:chat,text:"نسخهٔ فعلی را بررسی و از دکمهٔ انتشار همان پیش‌نمایش استفاده کنید."});
        return json({ok:true});
      }
      await showBotErrors(chat,messageId);
      return json({ok:true});
    }
    if (data.startsWith("botactivity:")) {
      await answerCallback(String(callback.id));
      await showBotActivity(callback.message?.chat?.id,callback.message?.message_id);
      return json({ok:true});
    }
    if (data.startsWith("botusage:")) {
      await answerCallback(String(callback.id));
      await showAiUsage(callback.message?.chat?.id, callback.message?.message_id);
      return json({ ok: true });
    }
    if (data.startsWith("botqueue:")) {
      const chat = callback.message?.chat?.id;
      const messageId = callback.message?.message_id;
      const parts = data.split(":");
      const action = parts[1];
      if(requestIsAssistant&&parts[2]){const own=await db.from("news_items").select("id").eq("id",parts[2]).eq("telegram_chat_id",userId).maybeSingle();if(own.error||!own.data){await answerCallback(String(callback.id),"این خبر در صف حساب شما نیست.");return json({ok:true});}}
      if (action === "refresh") {
        await answerCallback(String(callback.id));
        await showScheduledQueue(chat, messageId);
        return json({ ok: true });
      }
      if (action === "discard") {
        const discardId=parts[2]||"", chat=callback.message?.chat?.id;
        const {data:changed,error}=await db.from("news_items").update({scheduled_at:null,publication_state:"blocked",review_status:"pending",updated_at:new Date().toISOString()}).eq("id",discardId).eq("published",false).is("telegram_message_id",null).not("publication_state","in","(claimed,sending,unknown,sent)").select("id").maybeSingle();
        if(!error&&changed)await db.from("radin_preview_jobs").delete().eq("item_id",discardId).in("state",["queued","processing","failed"]);
        await answerCallback(String(callback.id),!error&&changed?"خبر از صف حذف شد.":"حذف از صف انجام نشد."); await showScheduledQueue(chat,messageId); return json({ok:true});
      }
      if (action === "publish") {
        const itemId=parts[2]||"", expectedRevision=Number(parts[3]||0), chat=callback.message?.chat?.id;
        const response=await fetch(supabaseUrl+"/functions/v1/radin-publish-news",{method:"POST",headers:{"content-type":"application/json",apikey:serviceKey,authorization:"Bearer "+serviceKey,"x-radin-telegram-secret":webhookSecret},body:JSON.stringify({id:itemId,action:"publish",expected_revision:expectedRevision,immediate:true})});
        let result:any={};try{result=await response.json();}catch{}
        if(!response.ok||!result.ok){await answerCallback(String(callback.id),String(result.message||result.error||"انتشار فوری انجام نشد").slice(0,180));await showScheduledQueue(chat,messageId);return json({ok:true});}
        await answerCallback(String(callback.id),"خبر بلافاصله منتشر شد.");
        await showScheduledQueue(chat,messageId);return json({ok:true});
      }
      const itemId = parts[2] || "";
      const { data: queue, error } = await db.from("news_items")
        .select("id,title,rewritten_title,scheduled_at,editorial_revision,publication_state,manual_schedule")
        .eq("published", false).is("telegram_message_id", null).not("scheduled_at", "is", null).eq("publication_state", "idle")
        .order("scheduled_at", { ascending: true }).limit(200);
      if (error) {
        await answerCallback(String(callback.id), "خواندن صف ناموفق بود.");
        return json({ ok: true });
      }
      const index = (queue || []).findIndex((item: any) => item.id === itemId);
      if (index < 0) {
        await answerCallback(String(callback.id), "این خبر دیگر در صف نیست.");
        await showScheduledQueue(chat, messageId);
        return json({ ok: true });
      }
      if (action === "cancel") {
        const { data: changed, error: cancelError } = await db.from("news_items")
          .update({ scheduled_at: null, review_status: "pending", publication_state: "blocked", updated_at: new Date().toISOString() })
          .eq("id", itemId).eq("published", false).not("scheduled_at", "is", null).select("id").maybeSingle();
        if (cancelError || !changed) {
          await answerCallback(String(callback.id), "لغو پست انجام نشد.");
          return json({ ok: true });
        }
        await db.from("bot_activity").insert({ event_type: "schedule_cancelled", item_id: itemId, actor: "telegram:" + userId, details: { title: queue[index].rewritten_title || queue[index].title } });
        await answerCallback(String(callback.id), "پست از صف زمان‌بندی خارج شد.");
        await showScheduledQueue(chat, messageId);
        return json({ ok: true });
      }
      const direction = action === "up" ? -1 : action === "down" ? 1 : 0;
      const neighborIndex = index + direction;
      if (!direction || neighborIndex < 0 || neighborIndex >= queue.length) {
        await answerCallback(String(callback.id), "این جابه‌جایی ممکن نیست.");
        return json({ ok: true });
      }
      const current = queue[index], neighbor = queue[neighborIndex];
      const safeAfter = Date.now() + 2 * 60 * 1000;
      if (Date.parse(current.scheduled_at) <= safeAfter || Date.parse(neighbor.scheduled_at) <= safeAfter) {
        await answerCallback(String(callback.id), "این پست نزدیک زمان انتشار است و دیگر جابه‌جا نمی‌شود.");
        return json({ ok: true });
      }
      if(current.manual_schedule||neighbor.manual_schedule){await answerCallback(String(callback.id),"زمان دستی از بخش تاریخ و ساعت تغییر می‌کند.");return json({ok:true});}
      const currentTime = current.scheduled_at, neighborTime = neighbor.scheduled_at;
      const { error: moveError } = await db.from("news_items").update({ scheduled_at: neighborTime, updated_at: new Date().toISOString() }).eq("id", current.id).eq("published", false);
      if (moveError) {
        await answerCallback(String(callback.id), "جابجایی انجام نشد.");
        return json({ ok: true });
      }
      const { error: swapError } = await db.from("news_items").update({ scheduled_at: currentTime, updated_at: new Date().toISOString() }).eq("id", neighbor.id).eq("published", false);
      if (swapError) {
        await db.from("news_items").update({ scheduled_at: currentTime, updated_at: new Date().toISOString() }).eq("id", current.id).eq("published", false);
        await answerCallback(String(callback.id), "جابجایی کامل نشد؛ صف به حالت قبل برگشت.");
        return json({ ok: true });
      }
      await db.from("bot_activity").insert({ event_type: "schedule_reordered", item_id: itemId, actor: "telegram:" + userId, details: { direction: action, swapped_with: neighbor.id } });
      await answerCallback(String(callback.id), action === "up" ? "پست یک جایگاه بالاتر رفت." : "پست یک جایگاه پایین‌تر رفت.");
      await showScheduledQueue(chat, messageId);
      return json({ ok: true });
    }
    if (data.startsWith("regenerate:")) {
      const styleMatch=data.match(/^regenerate:([0-9a-f-]{36})(?::(economic|creative))?$/i);
      if(!styleMatch){await answerCallback(String(callback.id),"روش طراحی معتبر نیست.");return json({ok:true});}
      const itemId=styleMatch[1],style=styleMatch[2],chat=callback.message?.chat?.id;
      const {data:item,error}=await db.from("news_items").select("id,published,review_status,telegram_chat_id,poster_style,poster_choice_token").eq("id",itemId).maybeSingle();
      if(error||!item||item.published||item.review_status==="rejected"){await answerCallback(String(callback.id),"خبر قابل بازتولید نیست.");return json({ok:true});}
      if(item.poster_style==='pending'){await answerCallback(String(callback.id),"ابتدا روش طراحی را انتخاب کنید.");await offerPosterChoice(itemId,chat,item.poster_choice_token);return json({ok:true});}
      const reset=await db.from("news_items").update({...(style?{poster_style:style,pending_graphic_prompt:null}:{}),graphic_image_url:null,graphic_quality_status:null,graphic_quality_score:null,graphic_quality_notes:null}).eq("id",itemId).eq("published",false);
      if(reset.error){await answerCallback(String(callback.id),"خبر در حال انتشار است؛ پس از بررسی دوباره تلاش کنید.");return json({ok:true});}
      await answerCallback(String(callback.id),"بازتولید در صف قرار گرفت.");await processStoryPreview(itemId,chat);return json({ok:true});
    }
    if (data.startsWith("botsettings:")) {
      const chat = callback.message?.chat?.id;
      const messageId = callback.message?.message_id;
      if (data === "botsettings:refresh") {
        await answerCallback(String(callback.id));
        await showBotSettings(chat, messageId);
        return json({ ok: true });
      }
      if (data === "botsettings:schedule") {
        await answerCallback(String(callback.id));
        await showScheduleSettings(chat, messageId, userId);
        return json({ ok: true });
      }
      if (data === "botsettings:queue") {
        await answerCallback(String(callback.id));
        await showQueueSettings(chat, messageId);
        return json({ ok: true });
      }
      const intervalMatch = data.match(/^botsettings:interval:(15|30|60|120)$/);
      if (intervalMatch) {
        const minutes = Number(intervalMatch[1]);
        const { error } = await db.from("bot_settings").update({
          schedule_interval_minutes: minutes, updated_at: new Date().toISOString(), updated_by: "telegram:" + userId,
        }).eq("id", "main");
        if (error) {
          await answerCallback(String(callback.id), "ذخیره فاصلهٔ زمان‌بندی ناموفق بود.");
          return json({ ok: true });
        }
        await db.from("bot_activity").insert({
          event_type: "settings_changed", actor: "telegram:" + userId,
          details: { setting: "schedule_interval_minutes", value: minutes },
        });
        await answerCallback(String(callback.id), "فاصلهٔ ارسال به " + minutes + " دقیقه تغییر کرد.");
        await showScheduleSettings(chat, messageId, userId);
        return json({ ok: true });
      }
      const limitMatch = data.match(/^botsettings:queue_limit:(5|10|20|30)$/);
      if (limitMatch) {
        const limit = Number(limitMatch[1]);
        const { error } = await db.from("bot_settings").update({
          queue_limit: limit, updated_at: new Date().toISOString(), updated_by: "telegram:" + userId,
        }).eq("id", "main");
        if (error) {
          await answerCallback(String(callback.id), "ذخیره تعداد صف ناموفق بود.");
          return json({ ok: true });
        }
        await db.from("bot_activity").insert({
          event_type: "settings_changed", actor: "telegram:" + userId,
          details: { setting: "queue_limit", value: limit },
        });
        await answerCallback(String(callback.id), "تعداد پست در هر نوبت به " + limit + " تغییر کرد.");
        await showQueueSettings(chat, messageId);
        return json({ ok: true });
      }
      if (data === "botsettings:fill_queue") {
        await answerCallback(String(callback.id), "در حال چیدن صف...");
        const result = await fillBotQueue(userId);
        await telegram("sendMessage", { chat_id: chat, text: result.message });
        await showBotSettings(chat, messageId);
        return json({ ok: true });
      }
      if (data === "botsettings:channel") {
        await answerCallback(String(callback.id));
        await telegram("sendMessage", { chat_id: chat, text: "برای تغییر کانال مقصد، نام کاربری کانال را با این دستور بفرستید:\n/channel @radinnews\n\nربات باید در کانال مقصد دسترسی ارسال داشته باشد." });
        return json({ ok: true });
      }
      if (data === "botsettings:auto") {
        const { data: current, error: readError } = await db.from("bot_settings").select("auto_publish").eq("id", "main").maybeSingle();
        if (readError || !current) {
          await answerCallback(String(callback.id), "تنظیمات خوانده نشد.");
          return json({ ok: true });
        }
        const next = current.auto_publish !== true;
        const { error } = await db.from("bot_settings").update({
          auto_publish: next, updated_at: new Date().toISOString(), updated_by: "telegram:" + userId,
        }).eq("id", "main");
        if (error) {
          await answerCallback(String(callback.id), "ذخیره تنظیمات ناموفق بود.");
          return json({ ok: true });
        }
        await db.from("bot_activity").insert({
          event_type: "settings_changed", actor: "telegram:" + userId,
          details: { setting: "auto_publish", value: next },
        });
        await answerCallback(String(callback.id), next ? "انتشار زمان‌بندی‌شده روشن شد." : "انتشار زمان‌بندی‌شده خاموش شد.");
        if (next) {
          const result = await fillBotQueue(userId);
          await telegram("sendMessage", { chat_id: chat, text: result.message });
          await showScheduledQueue(chat);
        }
        await showBotSettings(chat, messageId);
        return json({ ok: true });
      }
      await answerCallback(String(callback.id), "گزینهٔ تنظیمات شناخته نشد.");
      return json({ ok: true });
    }
    const editMatch = data.match(/^edit:(headline|caption|graphic):([0-9a-f-]{36})$/i);
    if (editMatch) {
      const editType = editMatch[1];
      const itemId = editMatch[2];
      const chatId = callback.message?.chat?.id;
      const { data: item } = await db.from("news_items").select("id,title,summary,rewritten_title,telegram_chat_id,published,review_status,publication_state,scheduled_at,graphic_image_url").eq("id", itemId).maybeSingle();
      if (!item || item.published || item.review_status === "rejected" ||
          (item.telegram_chat_id && String(item.telegram_chat_id) !== String(chatId))) {
        await answerCallback(String(callback.id), "این خبر دیگر قابل ویرایش نیست.");
        return json({ ok: true });
      }
      if (editType === "headline" && (item.publication_state !== "idle" || item.scheduled_at)) {
        await answerCallback(String(callback.id), "این خبر در صف یا در حال انتشار است؛ تیتر تغییر نکرد.");
        return json({ ok: true });
      }
      if (editType === "graphic" && !item.graphic_image_url) {
        await answerCallback(String(callback.id), "پوستر آماده‌ای برای ویرایش پیدا نشد.");
        return json({ ok: true });
      }
      const prompt = editType === "headline"
        ? "✏️ ویرایش تیتر\n"+headlineStoryLabel(item)+"\n\nتیتر جایگزین را فقط در پاسخ به همین پیام بفرستید (۸ تا ۵۲ نویسه). پیش‌نمایش همین خبر دوباره ساخته می‌شود."
        : editType === "caption"
        ? "متن کپشن خبر را در پاسخ به همین پیام بفرستید. متن جدید هنگام انتشار جایگزین متن فعلی می‌شود."
        : "این ویرایش با AI پولی انجام می‌شود؛ با ارسال توضیح، طراحی پولی را انتخاب می‌کنید. تغییرات تصویری موردنظر را دقیق و کوتاه بنویسید؛ مثلاً سوژه را بزرگ‌تر کن، نور را گرم‌تر کن یا پس‌زمینه را عوض کن. تیتر و کپشن خبر حفظ می‌شوند و نسخهٔ تازه برای بازبینی می‌آید.";
      const sentPrompt = await telegram("sendMessage", {
        chat_id: chatId, text: prompt,
        ...(editType==="headline"?{disable_web_page_preview:true,...(callback.message?.message_id?{reply_parameters:{message_id:callback.message.message_id,allow_sending_without_reply:true}}:{})}:{}),
        reply_markup: { force_reply: true, selective: true, input_field_placeholder: editType === "headline" ? "تیتر جدید..." : editType === "caption" ? "کپشن جدید..." : "تغییر تصویری..." },
      });
      if (!sentPrompt.response.ok || !sentPrompt.result.ok) {
        await answerCallback(String(callback.id), "ارسال درخواست ویرایش ناموفق بود.");
        return json({ ok: true });
      }
      const promptId = sentPrompt.result.result?.message_id;
      const { error: sessionError } = await db.from("news_items").update({
        telegram_chat_id: Number(chatId), telegram_edit_type: editType,
        telegram_edit_user_id: Number(userId), telegram_edit_prompt_message_id: promptId,
        telegram_edit_requested_at: new Date().toISOString(),
      }).eq("id", itemId);
      if (sessionError) {
        await answerCallback(String(callback.id), "ثبت درخواست ویرایش ناموفق بود.");
        return json({ ok: true });
      }
      await answerCallback(String(callback.id), editType === "graphic" ? "منتظر توضیح تغییر تصویر هستم." : "منتظر متن ویرایش‌شده هستم.");
      return json({ ok: true });
    }
    const restoreMatch=data.match(/^restorepub:([0-9a-f-]{36})$/i);
    if(restoreMatch){
      const itemId=restoreMatch[1],chatId=callback.message?.chat?.id,messageId=callback.message?.message_id;
      const {data:item,error:readError}=await db.from("news_items").select("id,title,rewritten_title,published,review_status,telegram_chat_id").eq("id",itemId).maybeSingle();
      if(readError||!item||!item.published){await answerCallback(String(callback.id),"این خبر منتشرشده پیدا نشد.");return json({ok:true});}
      const {data:changed,error}=await db.from("news_items").update({published:false,review_status:"pending",telegram_message_id:null,scheduled_at:null,updated_at:new Date().toISOString()}).eq("id",itemId).eq("published",true).select("id").maybeSingle();
      if(error||!changed){await answerCallback(String(callback.id),"بازگردانی خبر ناموفق بود.");return json({ok:true});}
      await db.from("bot_activity").insert({event_type:"publication_reopened",item_id:itemId,actor:"telegram:"+userId,details:{reason:"درخواست بازبینی/انتشار مجدد"}});
      await answerCallback(String(callback.id),"خبر برای ویرایش یا انتشار مجدد فعال شد.");
      await deliverEditorialPreview(db,itemId,chatId,botToken,true);
      return json({ok:true});
    }
    const match = data.match(/^(publish|reject|approve):([0-9a-f-]{36}):(\d+)$/i);
    if (!match) {
      await answerCallback(String(callback.id), "این دکمه قدیمی است؛ پیش‌نمایش نسخهٔ تازه را باز کنید.");
      return json({ ok: true });
    }
    const action = match[1];
    const itemId = match[2];
    const expectedRevision=Number(match[3]);
    if(action==="approve"){
      const logo=await inspectTelegramPublicationLogo(db,itemId,{actor:ownerIds.includes(userId)?undefined:userId,revision:expectedRevision});
      if(logo.decision!=="clear"){await answerCallback(String(callback.id),logoGateMessage(logo));return json({ok:true});}
      const approved=await db.rpc("approve_editorial_revision",{p_item_id:itemId,p_revision:expectedRevision,p_actor:"telegram:"+userId});
      await answerCallback(String(callback.id),approved.data===true?"این نسخه برای صف تأیید شد.":"نسخه تغییر کرده یا آماده نیست؛ پیش‌نمایش تازه را بررسی کنید.");
      if(approved.data===true)await fillBotQueue(userId);return json({ok:true});
    }
    if (action === "reject") {
      const { data: changed, error } = await db.from("news_items")
        .update({ review_status: "rejected", published: false, updated_at: new Date().toISOString() })
        .eq("id", itemId).eq("published", false).eq("editorial_revision",expectedRevision).select("id").maybeSingle();
      if (error || !changed) {
        await answerCallback(String(callback.id), "خبر پیدا نشد یا قبلاً منتشر شده است.");
        return json({ ok: true });
      }
      await answerCallback(String(callback.id), "خبر رد شد.");
      await db.from("bot_activity").insert({event_type:"rejected",item_id:itemId,actor:"telegram",details:{title:"رد خبر از طریق تلگرام"}});
      await telegram("editMessageReplyMarkup", {
        chat_id: callback.message?.chat?.id, message_id: callback.message?.message_id, reply_markup: { inline_keyboard: [] },
      });
      await telegram("sendMessage", { chat_id: callback.message?.chat?.id, text: "🗑 خبر رد شد و در کانال منتشر نمی‌شود." });
      return json({ ok: true });
    }

    const publishResponse = await fetch(supabaseUrl + "/functions/v1/radin-publish-news", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "apikey": serviceKey,
        "authorization":"Bearer "+serviceKey,
        "x-radin-telegram-secret": webhookSecret,
      },
      body: JSON.stringify({ id: itemId, action: "publish", expected_revision:expectedRevision, immediate:true }),
    });
    let publishResult: any = {};
    try { publishResult = await publishResponse.json(); } catch {}
    if (!publishResponse.ok || !publishResult.ok) {
      const reason = String(publishResult.message || publishResult.error || "انتشار انجام نشد");
      await answerCallback(String(callback.id), reason.slice(0, 180));
      return json({ ok: true });
    }
    await answerCallback(String(callback.id), "در کانال منتشر شد.");
    await telegram("editMessageReplyMarkup", {
      chat_id: callback.message?.chat?.id, message_id: callback.message?.message_id,
      reply_markup: { inline_keyboard: [
        [{text:"📥 بسته اینستاگرام",callback_data:"insta:export:"+itemId}],
        [{text:"🔁 بازگردانی برای ویرایش یا انتشار مجدد",callback_data:"restorepub:"+itemId}]
      ] }
    });
    await telegram("sendMessage", {
      chat_id: callback.message?.chat?.id,
      text: "✅ خبر در کانال منتشر شد.\nشناسه پیام: " + String(publishResult.message_id || "نامشخص") + "\n\nاگر پست کانال حذف شد یا نیاز به اصلاح داشت، «بازگردانی» را بزنید.",
    });
    return json({ ok: true });
  }

  const message = update.message ?? update.edited_message;
  if (!message?.chat?.id) return json({ ok: true });
  const chatId = message.chat.id;
  const userId = String(message.from?.id ?? "");
  const isAdmin = adminIds.includes(userId);
  const trialAccount = isAdmin ? null : await getTrialAccount(userId);
  const accessGrant = isAdmin ? null : await getActiveAccessGrant(userId);
  const trialActive = isAdmin || trialIsActive(trialAccount, chatId) || accessGrantIsActive(accessGrant, chatId);
  const messageText = String(message.text ?? message.caption ?? "").trim();
  const videoMedia = message.video || (message.document?.mime_type==='video/mp4'?message.document:null);
  const command = messageText.split(/\s+/, 1)[0].split("@", 1)[0];

  if(requestIsAssistant && (["/settings","/channel","/testpublish"].includes(command) || ["⚙️ تنظیمات ربات","تنظیمات ربات","💳 هزینه کارهای AI","🤖 مصرف AI"].includes(messageText))){
    await telegram("sendMessage",{chat_id:chatId,text:"تغییر تنظیمات و گزارش مصرف فقط در اختیار ادمین اصلی است."});return json({ok:true});
  }
  if(!isAdmin && trialActive && !message.contact){
    if(await handleTrialBrandSetup({db,telegram,message,userId,botToken}))return json({ok:true});
  }
  const replyConsentSource = messageText === "✅ موافقم و ادامه می‌دهم (سایت)" ? "site"
    : messageText === "✅ موافقم و ادامه می‌دهم" ? "telegram" : null;
  if (replyConsentSource) {
    if (isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "حساب مدیر از قبل دسترسی کامل دارد.", reply_markup: { remove_keyboard: true } });
      return json({ ok: true });
    }
    if (message.chat.type !== "private" || String(chatId) !== userId) {
      await telegram("sendMessage", { chat_id: chatId, text: "ثبت‌نام فقط در گفت‌وگوی خصوصی با ربات انجام می‌شود." });
      return json({ ok: true });
    }
    if (trialAccount?.phone_verified_at) {
      await telegram("sendMessage", { chat_id: chatId, text: "این حساب قبلاً دورهٔ آزمایشی خود را فعال کرده و دورهٔ دوم دریافت نمی‌کند." });
      return json({ ok: true });
    }
    const registration = {
      telegram_user_id: Number(userId), chat_id: Number(chatId),
      first_name: String(message.from?.first_name || "").slice(0, 128) || null,
      last_name: String(message.from?.last_name || "").slice(0, 128) || null,
      username: String(message.from?.username || "").slice(0, 64) || null,
      registration_source: replyConsentSource,
      consent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const consentSave = trialAccount
      ? await db.from("telegram_trial_accounts").update(registration).eq("telegram_user_id", Number(userId)).is("phone_verified_at", null)
      : await db.from("telegram_trial_accounts").insert(registration);
    if (consentSave.error) {
      console.error("Telegram reply-keyboard consent could not be stored", consentSave.error.message);
      await telegram("sendMessage", { chat_id: chatId, text: "ثبت موافقت انجام نشد؛ دوباره /start را بزنید." });
      return json({ ok: true });
    }
    await sendTrialContactRequest(chatId);
    return json({ ok: true });
  }

  if (message.contact) {
    if (isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "حساب مدیر از قبل دسترسی کامل دارد.", reply_markup: { remove_keyboard: true } });
      return json({ ok: true });
    }
    if (message.chat.type !== "private" || String(chatId) !== userId) {
      await telegram("sendMessage", { chat_id: chatId, text: "تأیید شماره فقط در گفت‌وگوی خصوصی با ربات انجام می‌شود." });
      return json({ ok: true });
    }
    if (String(message.contact.user_id ?? "") !== userId) {
      await telegram("sendMessage", { chat_id: chatId, text: "لطفاً فقط شمارهٔ متعلق به همین حساب تلگرام را با دکمهٔ تأیید شماره ارسال کنید." });
      return json({ ok: true });
    }
    if (!trialAccount?.consent_at) {
      await sendTrialConsent(chatId, "telegram");
      return json({ ok: true });
    }
    if (trialAccount.phone_verified_at) {
      const status = trialIsActive(trialAccount, chatId)
        ? "✅ حساب شما قبلاً تأیید شده است؛ دوره تا " + trialExpiryLabel(String(trialAccount.trial_expires_at)) + " فعال است."
        : "⏳ این حساب قبلاً دورهٔ آزمایشی خود را استفاده کرده است و دورهٔ دوم فعال نمی‌شود.";
      await telegram("sendMessage", { chat_id: chatId, text: status, reply_markup: { remove_keyboard: true } });
      return json({ ok: true });
    }
    let normalizedPhone = String(message.contact.phone_number || "").replace(/[^0-9]/g, "");
    if (normalizedPhone.startsWith("00")) normalizedPhone = normalizedPhone.slice(2);
    if (normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      await telegram("sendMessage", { chat_id: chatId, text: "شمارهٔ دریافت‌شده معتبر نیست. دوباره با دکمهٔ تلگرام تأیید کنید." });
      return json({ ok: true });
    }
    const fingerprint = await phoneFingerprint(normalizedPhone);
    const { data: phoneOwner, error: phoneLookupError } = await db.from("telegram_trial_accounts")
      .select("telegram_user_id").eq("phone_fingerprint", fingerprint).maybeSingle();
    if (phoneLookupError) {
      console.error("Telegram phone uniqueness lookup failed", phoneLookupError.message);
      await telegram("sendMessage", { chat_id: chatId, text: "بررسی شماره انجام نشد؛ چند لحظه بعد دوباره تلاش کنید." });
      return json({ ok: true });
    }
    if (phoneOwner && String(phoneOwner.telegram_user_id) !== userId) {
      await telegram("sendMessage", { chat_id: chatId, text: "این شماره قبلاً برای فعال‌سازی یک دورهٔ آزمایشی استفاده شده است. برای بررسی بیشتر با پشتیبانی تماس بگیرید." });
      return json({ ok: true });
    }
    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + 24 * 60 * 60 * 1000);
    const { data: activated, error: activationError } = await db.from("telegram_trial_accounts").update({
      chat_id: Number(chatId),
      first_name: String(message.from?.first_name || "").slice(0, 128) || null,
      last_name: String(message.from?.last_name || "").slice(0, 128) || null,
      username: String(message.from?.username || "").slice(0, 64) || null,
      phone_fingerprint: fingerprint,
      phone_verified_at: startedAt.toISOString(),
      trial_started_at: startedAt.toISOString(),
      trial_expires_at: expiresAt.toISOString(),
      updated_at: startedAt.toISOString(),
    }).eq("telegram_user_id", Number(userId)).is("phone_verified_at", null).select("telegram_user_id").maybeSingle();
    if (activationError || !activated) {
      console.error("Telegram trial activation failed", activationError?.message || "registration is not pending");
      await telegram("sendMessage", { chat_id: chatId, text: "فعال‌سازی دوره انجام نشد. اگر قبلاً ثبت‌نام کرده‌اید، از بخش حساب کاربری وضعیت را ببینید؛ در غیر این صورت دوباره /start را بزنید." });
      return json({ ok: true });
    }
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "✅ ثبت‌نام و احراز هویت انجام شد. دورهٔ آزمایشی ۲۴ساعتهٔ شما تا " + trialExpiryLabel(expiresAt.toISOString()) + " فعال است. حالا می‌توانید لینک یا محتوای خبری را برای ساخت پیش‌نمایش بفرستید. انتشار نهایی در کانال عمومی فقط با تأیید مدیر انجام می‌شود.",
      reply_markup: { ...mainMenuReplyMarkup(false, true), input_field_placeholder: "لینک یا خبر را بفرستید" },
      disable_web_page_preview: true,
    });
    await handleTrialBrandSetup({db,telegram,message:{...message,text:"/brand"},userId,botToken});
    await sendWebAccountPanel(chatId);
    return json({ ok: true });
  }

  if (message.reply_to_message?.message_id && messageText && (isAdmin || trialActive)) {
    const {data:editing}=await db.from("news_items").select("id,title,summary,rewritten_title,telegram_edit_type,telegram_edit_requested_at,telegram_preview_message_id")
      .eq("telegram_chat_id",chatId).eq("telegram_edit_user_id",Number(userId))
      .eq("telegram_edit_prompt_message_id",Number(message.reply_to_message.message_id)).not("telegram_edit_type","is",null).maybeSingle();
    if(editing){
      const expired=Date.now()-Date.parse(String(editing.telegram_edit_requested_at||""))>30*60*1000;
      const value=messageText.trim();const type=editing.telegram_edit_type;
      if(expired||!Number.isFinite(Date.parse(String(editing.telegram_edit_requested_at||"")))){await telegram("sendMessage",{chat_id:chatId,text:"مهلت ویرایش تمام شده؛ دوباره از دکمه‌های خبر اقدام کنید."});return json({ok:true});}
      if(type==="caption"&&(!value||value.length>900)||type==="headline"&&(value.length<8||value.length>52||value.includes("\n"))||type==="graphic"&&(value.length<4||value.length>600)){
        await telegram("sendMessage",{chat_id:chatId,text:"طول متن معتبر نیست: کپشن تا ۹۰۰، تیتر ۸ تا ۵۲ و توضیح تصویر ۴ تا ۶۰۰ نویسه."});return json({ok:true});
      }
      const clear={telegram_edit_type:null,telegram_edit_user_id:null,telegram_edit_prompt_message_id:null,telegram_edit_requested_at:null,updated_at:new Date().toISOString()};
      const patch=type==="caption"?{...clear,rewritten_text:value,telegram_caption_edited:true}:type==="headline"?{...clear,rewritten_title:value,telegram_headline_edited:true,graphic_image_url:null}:{...clear,poster_style:"creative",pending_graphic_prompt:value,graphic_image_url:null};
      let write=db.from("news_items").update(patch).eq("id",editing.id).eq("published",false);
      if(type==="headline")write=write.eq("telegram_chat_id",chatId).eq("telegram_edit_user_id",Number(userId))
        .eq("telegram_edit_prompt_message_id",Number(message.reply_to_message.message_id)).eq("telegram_edit_type","headline")
        .eq("publication_state","idle").neq("review_status","rejected").is("scheduled_at",null);
      const saved=await write.select("id").maybeSingle();
      if(saved.error||!saved.data){await telegram("sendMessage",{chat_id:chatId,text:"خبر در حال انتشار یا نیازمند بررسی نتیجهٔ ارسال است؛ ویرایش ذخیره نشد."});return json({ok:true});}
      if(type==="caption")await deliverEditorialPreview(db,editing.id,chatId,botToken,isAdmin,editing.telegram_preview_message_id||null);
      else await processStoryPreview(editing.id,chatId);
      await db.from("bot_activity").insert({event_type:type+"_edited",item_id:editing.id,actor:"telegram:"+userId,details:{length:value.length}});
      await telegram("sendMessage",{chat_id:chatId,text:type==="headline"?"تیتر برای این خبر ذخیره شد:\n"+headlineStoryLabel(editing)+"\n\nپیش‌نمایش جدید نیاز به تأیید دارد.":"ویرایش ذخیره شد؛ نسخهٔ جدید دوباره نیاز به تأیید دارد."});return json({ok:true});
    }
    const replied=message.reply_to_message;
    if(String(replied?.from?.id)===botToken.split(":")[0]&&/^(?:✏️ ویرایش تیتر\n|تیتر جایگزین را در پاسخ به همین پیام)/u.test(String(replied?.text||""))){
      await telegram("sendMessage",{chat_id:chatId,text:"این درخواست تیتر دیگر فعال نیست. از کارت همان خبر دوباره «وارد کردن تیتر» را بزنید."});return json({ok:true});
    }
  }

  if ((command === "/testpublish") && isAdmin) {
    const testText = "🧪 پیام آزمایشی ربات خبر رادین\n\nاین پیام برای بررسی اتصال ربات به کانال منتشر شده است.\n\nپس از تأیید اتصال، این پیام را می‌توانید حذف کنید.";
    const sent = await telegram("sendMessage", { chat_id: "@radinnews", text: testText, disable_web_page_preview: true });
    const reply = sent.response.ok && sent.result.ok
      ? "✅ پیام آزمایشی با موفقیت در @radinnews منتشر شد. شناسه پیام: " + String(sent.result.result?.message_id ?? "نامشخص")
      : "❌ ارسال آزمایشی ناموفق بود. مجوز ارسال ربات در کانال را بررسی کنید.";
    await telegram("sendMessage", { chat_id: chatId, text: reply, disable_web_page_preview: true });
    return json({ ok: true });
  }
  if (messageText === "⚙️ تنظیمات ربات" || messageText === "تنظیمات ربات") {
    if (!isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "این بخش فقط برای مدیر ربات در دسترس است.", reply_markup: mainMenuReplyMarkup(isAdmin, trialActive) });
    } else {
      await showBotSettings(chatId);
    }
    return json({ ok: true });
  }
  if (messageText === "🔐 ثبت‌نام و شروع آزمایشی") {
    if (trialAccount?.phone_verified_at) {
      const status = trialIsActive(trialAccount, chatId)
        ? "✅ دورهٔ آزمایشی شما فعال است و تا " + trialExpiryLabel(String(trialAccount.trial_expires_at)) + " ادامه دارد."
        : "⏳ دورهٔ آزمایشی این حساب قبلاً استفاده شده است و دوباره فعال نمی‌شود.";
      await telegram("sendMessage", { chat_id: chatId, text: status, reply_markup: mainMenuReplyMarkup(isAdmin, trialActive) });
    } else if (trialAccount?.consent_at) {
      await sendTrialContactRequest(chatId);
    } else {
      await sendTrialConsent(chatId, "site");
    }
    return json({ ok: true });
  }
  if (messageText === "📨 ثبت خبر") {
    if (!isAdmin && !trialActive) {
      await telegram("sendMessage", { chat_id: chatId, text: "برای ثبت خبر ابتدا احراز هویت کنید و دورهٔ آزمایشی را فعال کنید.", reply_markup: mainMenuReplyMarkup(isAdmin, trialActive) });
      return json({ ok: true });
    }
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "خبر را همین‌جا بفرستید: لینک خبر، متن خبر، یا خبر فورواردشده همراه عکس یا ویدیو. برای عکس و ویدیوی فورواردی لینک لازم نیست.",
      reply_markup: mainMenuReplyMarkup(isAdmin, trialActive),
      disable_web_page_preview: true,
    });
    return json({ ok: true });
  }
  if (messageText.replace(/[\uFE0E\uFE0F]/g,"").replace(/^[^\p{L}\p{N}]+/u,"").trim() === "صف انتشار" || command === "/queue") {
    if (!isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "نمایش صف فقط برای مدیر ربات در دسترس است.", reply_markup: mainMenuReplyMarkup(isAdmin, trialActive) });
    } else {
      try{await showScheduledQueue(chatId);}catch{await telegram("sendMessage",{chat_id:chatId,text:"نمایش صف موقتاً ناموفق بود؛ /queue را دوباره بزنید. هیچ خبری دوباره منتشر نشد."});}
    }
    return json({ ok: true });
  }
  if (messageText === "📚 تاریخچه خبرها" || messageText === "💳 هزینه کارهای AI" || messageText === "🤖 مصرف AI") {
    if (!isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "این گزارش فقط برای مدیر ربات در دسترس است.", reply_markup: mainMenuReplyMarkup(isAdmin, trialActive) });
      return json({ ok: true });
    }
    const panel = await telegram("sendMessage", { chat_id: chatId, text: "در حال آماده‌سازی گزارش…" });
    const panelId = Number(panel.result?.result?.message_id || 0);
    if (panel.response.ok && panel.result.ok && panelId) {
      if (messageText === "📚 تاریخچه خبرها") await showBotActivity(chatId, panelId);
      else await showAiUsage(chatId, panelId);
    }
    return json({ ok: true });
  }
  if (command === "/panel" || messageText === "👤 حساب کاربری") {
    if (message.chat.type !== "private" || String(chatId) !== userId) {
      await telegram("sendMessage", { chat_id: chatId, text: "پنل حساب را فقط در گفت‌وگوی خصوصی با ربات باز کنید." });
      return json({ ok: true });
    }
    const hasTrial = trialIsActive(trialAccount, chatId);
    const hasTimedAccess = accessGrantIsActive(accessGrant, chatId);
    const accountStatus = isAdmin ? (requestIsOwner ? "ادمین اصلی" : "ادمین دستیار")
      : hasTrial ? "دورهٔ آزمایشی فعال تا " + trialExpiryLabel(String(trialAccount?.trial_expires_at))
      : hasTimedAccess ? "دسترسی یک‌ساعته فعال تا " + trialExpiryLabel(String(accessGrant?.expires_at))
      : trialAccount?.phone_verified_at ? "دورهٔ آزمایشی پایان یافته"
      : trialAccount?.consent_at ? "در انتظار تأیید شماره"
      : "ثبت‌نام نشده";
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "👤 حساب رادین نیوز\nشناسه تلگرام: " + String(userId || chatId) + "\nدسترسی: " + accountStatus + ((hasTrial || hasTimedAccess || isAdmin) ? "\n\nخبرها و فعالیت‌های این حساب در پنل شخصی دیده می‌شود." : "\n\nبرای شروع، ثبت‌نام و تأیید شماره را در ربات کامل کنید."),
      reply_markup: mainMenuReplyMarkup(isAdmin, trialActive),
      disable_web_page_preview: true,
    });
    await sendWebAccountPanel(chatId);
    return json({ ok: true });
  }
  if (messageText === "💬 پشتیبانی") {
    const supportTargets = adminIds.filter((id) => id !== userId).slice(0, 5);
    const supportKeyboard: any[] = supportTargets.map((id, index) => [{
      text: "💬 تماس با مدیر " + (index + 1),
      url: "tg://user?id=" + id,
      style: "primary",
    }]);
    if (isAdmin) supportKeyboard.unshift([{ text: "🛠 پشتیبانی و تعمیر همه بخش‌ها", callback_data: "rpr:home" }], [{ text: "🎬 خطاهای زیرنویس من", callback_data: "ig:errors" }]);
    const supportSent = await telegram("sendMessage", {
      chat_id: chatId,
      text: supportTargets.length
        ? "برای پشتیبانی، روی نام یکی از مدیران بزنید و پیام خود را در گفت‌وگوی خصوصی برای او بفرستید."
        : "شما تنها مدیر ثبت‌شده هستید. برای پشتیبانی فنی از همین گفت‌وگو با شناسهٔ حساب خود استفاده کنید.",
      reply_markup: supportKeyboard.length ? { inline_keyboard: supportKeyboard } : undefined,
      disable_web_page_preview: true,
    });
    if (supportSent.response.status === 400 && supportSent.result?.ok === false) {
      await telegram("sendMessage", { chat_id: chatId, text: "💬 پشتیبانی\nتلگرام لینک تماس مستقیم را نپذیرفت. برای بررسی خطای زیرنویس از دکمهٔ زیر یا /support_errors استفاده کنید؛ کد و شناسهٔ درخواست را برای مدیر خود بفرستید.", ...(isAdmin ? { reply_markup: { inline_keyboard: [[{ text: "🛠 پشتیبانی و تعمیر", callback_data: "rpr:home" }]] } } : {}) });
    }
    return json({ ok: true });
  }
  if (command === "/start") {
    const botIdentity = await telegram("getMe", {});
    console.log("Telegram /start bot identity", {
      username: botIdentity.result?.result?.username || null,
      get_me_ok: botIdentity.response.ok && botIdentity.result?.ok === true,
    });
    const menuButton = await telegram("setChatMenuButton", { menu_button: { type: "commands" } });
    if (!menuButton.response.ok || !menuButton.result?.ok) console.error("Could not set persistent Telegram menu button", menuButton.result?.description || "");
    const defaultCommands = [
      { command: "start", description: "♻️ شروع مجدد" },
      { command: "help", description: "ℹ️ راهنما و قوانین" },
      { command: "categories", description: "🗂 دسته‌بندی خبرها" },
      { command: "panel", description: "👤 پنل حساب کاربری" },
    ];
    const commands = await telegram("setMyCommands", { commands: defaultCommands });
    if (!commands.response.ok || !commands.result?.ok) console.error("Could not set Telegram commands", commands.result?.description || "");
    if (requestIsOwner) {
      const adminCommands = [
        ...defaultCommands,
        { command: "assistants", description: "👥 مدیریت دستیارها" },
        { command: "settings", description: "⚙️ تنظیمات ربات" },
        { command: "status", description: "📊 وضعیت ربات" },
      ];
      const scoped = await telegram("setMyCommands", {
        scope: { type: "chat", chat_id: chatId },
        commands: adminCommands,
      });
      if (!scoped.response.ok || !scoped.result?.ok) console.error("Could not set admin Telegram commands", scoped.result?.description || "");
    }
    const startPayload = messageText.split(/\s+/, 2)[1] || "";
    if (!isAdmin) {
      if (message.chat.type !== "private" || String(chatId) !== userId) {
        await telegram("sendMessage", { chat_id: chatId, text: "برای ثبت‌نام، از دکمهٔ ورود سایت ربات را در گفت‌وگوی خصوصی باز کنید." });
        return json({ ok: true });
      }
      const registrationSource = startPayload.toLowerCase() === "site" ? "site" : "telegram";
      console.log("Telegram /start flow", {
        chat_type: message.chat?.type || null,
        is_admin: isAdmin,
        trial_account_found: Boolean(trialAccount),
        consent_recorded: Boolean(trialAccount?.consent_at),
        phone_verified: Boolean(trialAccount?.phone_verified_at),
        registration_source: registrationSource,
      });
      if (trialActive) {
        const hasTrial = trialIsActive(trialAccount, chatId);
        const activeUntil = hasTrial ? trialAccount?.trial_expires_at : accessGrant?.expires_at;
        const accessType = hasTrial ? "دورهٔ آزمایشی ۲۴ساعته" : "دسترسی یک‌ساعته";
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "✅ حساب شما احراز هویت شده است. " + accessType + " تا " + trialExpiryLabel(String(activeUntil)) + " فعال است؛ لینک یا محتوای خبر را بفرستید تا پیش‌نمایش ساخته شود.",
          reply_markup: mainMenuReplyMarkup(false, true), disable_web_page_preview: true,
        });
        if (startPayload.toLowerCase() === "panel") await sendWebAccountPanel(chatId);
      } else if (trialAccount?.phone_verified_at) {
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "⏳ دورهٔ آزمایشی ۲۴ساعتهٔ این حساب پایان یافته و دوباره فعال نمی‌شود. از «حساب کاربری» در ربات پنل را باز کنید و برای دسترسی یک‌ساعته درخواست بفرستید.",
          reply_markup: mainMenuReplyMarkup(false, false), disable_web_page_preview: true,
        });
        if (startPayload.toLowerCase() === "panel") await sendWebAccountPanel(chatId);
      } else if (trialAccount?.consent_at) {
        await sendTrialContactRequest(chatId);
      } else {
        await sendTrialConsent(chatId, registrationSource);
      }
      return json({ ok: true });
    }
    const welcome = await telegram("sendMessage", {
      chat_id: chatId,
      text: "به ربات خبر رادین خوش آمدید.\n\nبرای ثبت خبر، لینک را بفرستید یا متن، عکس و ویدیو را از منابع مختلف فوروارد کنید؛ برای عکس و ویدیوی فورواردی لینک لازم نیست. پس از آماده‌شدن گرافیک، پیش‌نمایش را ببینید و انتشار را تأیید کنید.\n\nدکمهٔ ثابت Menu فرمان‌ها را باز می‌کند؛ دکمه‌های رنگی پایین صفحه دسترسی سریع به بخش‌های ربات هستند.",
      reply_markup: mainMenuReplyMarkup(isAdmin, trialActive),
      disable_web_page_preview: true,
    });
    console.log("Telegram /start welcome result", { ok: welcome.response.ok && welcome.result?.ok === true });
    if (startPayload.toLowerCase() === "panel" && message.chat.type === "private") await sendWebAccountPanel(chatId);
    return json({ ok: true });
  }
  if (command === "/help" || messageText === "ℹ️ راهنما و قوانین" || messageText === "ℹ️ راهنما") {
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "راهنمای ثبت دستی خبر:\n۱) لینک خبر را بفرستید، یا خبر را همراه عکس یا ویدیو فوروارد کنید؛ برای رسانهٔ فورواردشده لینک الزامی نیست.\n۲) عنوان خبر باید در کپشن یا متن باشد.\n۳) ربات پیش‌نمایش گرافیکی می‌سازد؛ برای ویدیو، خود ویدیو همراه کاور منتشر می‌شود.\n۴) کپشن خبر زیر ویدیو می‌آید و لینک و تگ منبع از متن انتشار پاک می‌شود.\n۵) با دکمهٔ انتشار در پیش‌نمایش، خبر را تأیید کنید.\n\nمدیر: «⚙️ تنظیمات ربات» صف و زمان‌بندی را باز می‌کند.\nبرای شروع دوباره، دکمهٔ Menu را باز کنید و «♻️ شروع مجدد» را بزنید.",
      reply_markup: mainMenuReplyMarkup(isAdmin, trialActive),
      disable_web_page_preview: true,
    });
    return json({ ok: true });
  }
  if (command === "/categories") {
    await telegram("sendMessage", { chat_id: chatId, text: "دسته‌بندی‌های اولیه:\n🇮🇷 ایران\n🌍 جهان\n🏛 سیاست\n💹 اقتصاد\n🚨 حوادث\n💻 فناوری و هوش مصنوعی\n⚽ ورزش\n✨ خبرهای جالب" });
    return json({ ok: true });
  }
  if (command === "/settings") {
    if (!isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "این دستور فقط برای مدیر ربات در دسترس است." });
      return json({ ok: true });
    }
    await showBotSettings(chatId);
    return json({ ok: true });
  }
  if (command === "/channel") {
    if (!isAdmin) {
      await telegram("sendMessage", { chat_id: chatId, text: "این دستور فقط برای مدیر ربات در دسترس است." });
      return json({ ok: true });
    }
    const rawChannel = messageText.split(/\s+/, 2)[1] || "";
    const channel = rawChannel.startsWith("@") ? rawChannel : "@" + rawChannel;
    if (!/^@[A-Za-z0-9_]{5,}$/.test(channel)) {
      await telegram("sendMessage", { chat_id: chatId, text: "نام کاربری کانال معتبر نیست. نمونه: /channel @radinnews" });
      return json({ ok: true });
    }
    const { error } = await db.from("bot_settings").update({
      channel_username: channel, updated_at: new Date().toISOString(), updated_by: "telegram:" + userId,
    }).eq("id", "main");
    if (error) {
      await telegram("sendMessage", { chat_id: chatId, text: "ذخیره کانال مقصد ناموفق بود. لطفاً دوباره تلاش کنید." });
      return json({ ok: true });
    }
    await db.from("bot_activity").insert({
      event_type: "settings_changed", actor: "telegram:" + userId,
      details: { setting: "channel_username", value: channel },
    });
    await telegram("sendMessage", { chat_id: chatId, text: "✅ کانال مقصد به " + channel + " تغییر کرد. برای دیدن وضعیت /settings را بفرستید." });
    return json({ ok: true });
  }
  if (command === "/status" && isAdmin) {
    const { data: settings } = await db.from("bot_settings")
      .select("auto_publish,schedule_interval_minutes,queue_limit").eq("id", "main").maybeSingle();
    const counts = await getBotQueueCounts();
    await telegram("sendMessage", {
      chat_id: chatId,
      text: [
        "✅ وب‌هوک پاسخ‌گو است.",
        "🔐 احراز هویت مدیر فعال است.",
        "🤖 ارسال خودکار: " + (settings?.auto_publish ? "روشن" : "خاموش"),
        "🕒 فاصلهٔ زمان‌بندی: هر " + String(settings?.schedule_interval_minutes || 60) + " دقیقه",
        "📦 سقف چیدن صف: " + String(settings?.queue_limit || 10) + " پست در هر نوبت",
        "📬 پست‌های در صف: " + counts.total + " | زمان‌بندی‌شده: " + counts.scheduled,
      ].join("\n"),
    });
    return json({ ok: true });
  }

  if (!isAdmin && !trialActive) {
    if (message.chat.type !== "private") {
      await telegram("sendMessage", { chat_id: chatId, text: "ثبت‌نام و استفادهٔ آزمایشی در گفت‌وگوی خصوصی با ربات انجام می‌شود." });
    } else if (trialAccount?.phone_verified_at) {
      await telegram("sendMessage", { chat_id: chatId, text: "⏳ دورهٔ آزمایشی ۲۴ساعتهٔ این حساب پایان یافته است و تکرار نمی‌شود. برای ادامه با پشتیبانی تماس بگیرید.", reply_markup: mainMenuReplyMarkup(false, false) });
    } else if (trialAccount?.consent_at) {
      await sendTrialContactRequest(chatId);
    } else {
      await sendTrialConsent(chatId, "site");
    }
    return json({ ok: true });
  }
  if (!isAdmin && message.chat.type !== "private") {
    await telegram("sendMessage", { chat_id: chatId, text: "ثبت و پردازش خبر برای کاربران آزمایشی فقط در گفت‌وگوی خصوصی با ربات فعال است." });
    return json({ ok: true });
  }
  if (!messageText && !message.photo?.length && !videoMedia) {
    await telegram("sendMessage", { chat_id: chatId, text: "لینک خبر یا خبر فورواردشده را همراه لینک بفرستید. برای راهنما /help را بزنید." });
    return json({ ok: true });
  }

  const textLink = (message.entities || message.caption_entities || []).find((entity: any) => entity.type === "text_link")?.url;
  const foundUrl = textLink || messageText.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[)\],.!؟،]+$/g, "");
  let sourceUrl: URL | null = null;
  if (foundUrl) {
    try {
      sourceUrl = new URL(String(foundUrl));
      if (!["http:", "https:"].includes(sourceUrl.protocol) || sourceUrl.username || sourceUrl.password ||
          sourceUrl.hostname === "localhost" || sourceUrl.hostname.endsWith(".local") ||
          sourceUrl.hostname.endsWith(".internal") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(sourceUrl.hostname) ||
          (sourceUrl.port && sourceUrl.port !== "80" && sourceUrl.port !== "443")) throw new Error("unsafe URL");
      sourceUrl.hash = "";
    } catch {
      sourceUrl = null;
    }
  }
  const forwardOrigin = message.forward_origin;
  const forwardChat = forwardOrigin?.chat || forwardOrigin?.sender_chat || message.forward_from_chat;
  const forwardMessageId = forwardOrigin?.message_id || message.forward_from_message_id;
  const forwardedFromTelegram = Boolean(forwardOrigin || message.forward_from_chat || message.forward_from || message.forward_sender_name);
  const manualTelegramMedia = !sourceUrl && Boolean(message.photo?.length || videoMedia);
  const textOnlyForward = !sourceUrl && !manualTelegramMedia && forwardedFromTelegram && messageText.length > 0;
  if (!sourceUrl && !manualTelegramMedia && !textOnlyForward) {
    await telegram("sendMessage", {
      chat_id: chatId,
      text: "لینک پیدا نشد. لینک خبر را بفرستید، یا خبر را همراه عکس فوروارد کنید؛ فوروارد عکس بدون لینک هم پذیرفته می‌شود.",
      disable_web_page_preview: true,
    });
    return json({ ok: true });
  }
  const canonicalUrl = sourceUrl
    ? sourceUrl.toString()
    : "telegram:forwarded/" + String(forwardChat?.id || chatId) + "/" + String(forwardMessageId || message.message_id || update.update_id);
  const acknowledgement = await telegram("sendMessage", {
    chat_id: chatId,
    text: isAdmin&&videoMedia?"📥 ویدیو دریافت شد؛ در حال ذخیره برای انتخاب ترجمه و زیرنویس...":"📥 خبر دریافت شد؛ در حال تحلیل و آنالیز محتوایی، ترجمه و آماده‌سازی خروجی...",
    disable_web_page_preview: true,
  });
  if (!acknowledgement.response.ok || !acknowledgement.result.ok) {
    console.error("Telegram receipt acknowledgement failed", acknowledgement.response.status, acknowledgement.result?.description || "unknown");
  }
  const { data: existing } = await db.from("news_items")
    .select("id,published,review_status,graphic_image_url,telegram_chat_id").eq("source_url", canonicalUrl).maybeSingle();
  if (existing?.published) {
    await telegram("sendMessage", { chat_id: chatId, text: "این لینک قبلاً در کانال منتشر شده است." });
    return json({ ok: true });
  }
  if (!isAdmin && existing && String(existing.telegram_chat_id || "") !== String(chatId)) {
    await telegram("sendMessage", { chat_id: chatId, text: "این خبر قبلاً برای بررسی ثبت شده است و امکان ویرایش پیش‌نمایش متعلق به حساب دیگری وجود ندارد." });
    return json({ ok: true });
  }

  let html = "";
  let metaTitle = "";
  let metaDescription = "";
  let metaImage = "";
  let metaDate = "";
  if (sourceUrl) {
    try {
      const page = await publicSourceFetch(canonicalUrl, {
        signal: AbortSignal.timeout(10000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; RadinNewsBot/1.0)", "accept": "text/html,application/xhtml+xml" },
      });
      const contentType = page.headers.get("content-type") || "";
      if (page.ok && contentType.includes("text/html")) html = new TextDecoder().decode(await limitedBody(page,1500000));
    } catch (error) {
      console.warn("Source page fetch failed", String(error));
    }
  }
  const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const meta = (key: string) => {
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      const field = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (field === key.toLowerCase()) return decode(tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] || "");
    }
    return "";
  };
  metaTitle = meta("og:title") || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  metaDescription = meta("og:description") || meta("description") || meta("twitter:description");
  metaImage = meta("og:image") || meta("twitter:image") || meta("twitter:image:src");
  metaDate = meta("article:published_time") || meta("datePublished");
  try { if (metaImage && sourceUrl) metaImage = new URL(metaImage, canonicalUrl).toString(); } catch { metaImage = ""; }

  let manualText = messageText.replace(/^\/submit(?:@\w+)?\s*/i, "").replace(String(foundUrl || ""), "").trim();
  if (forwardedFromTelegram) {
    manualText = manualText
      .replace(/https?:\/\/[^\s<>]+|(?:www\.)?t\.me\/[^\s<>]+|telegram\.me\/[^\s<>]+/gi, "")
      .split(/\r?\n/)
      .filter((line: string) => !/^\s*(?:[🔗🌐📢📰]\s*)?(?:منبع(?:\s+خبر)?|لینک(?:\s+منبع)?|source|channel)\s*[:：-]/i.test(line))
      .filter(Boolean)
      .join("\n");
  }
  const manualLines = manualText.split(/\r?\n/).map((line: string) => line.trim()).filter(Boolean);
  const forwardSource = String(forwardChat?.username ? "@" + forwardChat.username : forwardChat?.title || message.forward_from?.first_name || message.forward_sender_name || "منبع تلگرامی");
  const stripSourceTagAndAdjacentEmoji = (value: string, handle: string) => {
    const username = handle.replace(/^@/, "");
    if (!/^[a-z0-9_]+$/i.test(username)) return value;
    const emoji = "(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E)?(?:\\u{1F3FB}-\\u{1F3FF})?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E)?(?:\\u{1F3FB}-\\u{1F3FF})?)*|\\p{Regional_Indicator}{2})";
    const tagPattern = new RegExp("(?:" + emoji + "[ \\t]*)*@" + username + "(?:[ \\t]*" + emoji + ")*", "giu");
    return value.replace(tagPattern, "");
  };
  const forwardedChannelHandle = String(forwardChat?.username || "");
  const stripForwardTrace = (value: string) => {
    let cleaned = value.replace(/https?:\/\/[^\s<>]+|(?:www\.)?t\.me\/[^\s<>]+|telegram\.me\/[^\s<>]+/gi, "");
    if (forwardedFromTelegram && forwardedChannelHandle) {
      cleaned = stripSourceTagAndAdjacentEmoji(cleaned, forwardedChannelHandle);
    }
    return cleanEditorialBody(cleaned,'telegram')
      .split(/\r?\n/)
      .filter((line: string) => !/^\s*(?:[🔗🌐📢📰]\s*)?(?:منبع(?:\s+خبر)?|لینک(?:\s+منبع)?|source|channel)\s*[:：-]/i.test(line))
      .filter(Boolean)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };
  let titleCandidate = manualLines[0] || metaTitle || (isAdmin&&videoMedia?"ویدیوی ارسالی":"");
  let summaryCandidate = forwardedFromTelegram ? manualText : (manualLines.slice(1).join("\n") || metaDescription || manualText || "");
  if (textOnlyForward && titleCandidate.length > 160) {
    const sentence = titleCandidate.match(/^.{35,150}?[.!؟](?:\s|$)/u)?.[0]?.trim();
    titleCandidate = sentence || titleCandidate.slice(0, 120).trim();
    summaryCandidate = [manualText, summaryCandidate].filter(Boolean).join("\n").slice(0, 5000);
  }
  const title = (forwardedFromTelegram ? stripForwardTrace(titleCandidate) : titleCandidate).slice(0, 500);
  const summary = (forwardedFromTelegram ? stripForwardTrace(summaryCandidate) : summaryCandidate).slice(0, 5000);
  const sourceName = forwardedFromTelegram ? forwardSource : (sourceUrl?.hostname.replace(/^www\./i, "") || forwardSource);

  const duplicateTokens = (value: string) => {
    const stop = new Set(["و","در","به","از","که","با","برای","این","آن","یک","را","بر","تا","اما","نیز","شد","شود","کرد","کرده","می","خواهد","است","بود","هست","های","ها"]);
    return new Set(value.normalize("NFKC").toLowerCase()
      .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[ۀة]/g, "ه")
      .replace(/https?:\/\/\S+|@\w+/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ").split(/\s+/)
      .filter((token) => token.length > 1 && !stop.has(token)));
  };
  const tokenSimilarity = (left: Set<string>, right: Set<string>) => {
    if (!left.size || !right.size) return 0;
    let common = 0;
    for (const token of left) if (right.has(token)) common++;
    return common / (left.size + right.size - common);
  };
  const duplicateSince = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const { data: recentStories, error: duplicateLookupError } = await db.from("news_items")
    .select("id,title,summary,original_summary,rewritten_title,source_url,published,scheduled_at,created_at")
    .gte("created_at", duplicateSince).order("created_at", { ascending: false }).limit(300);
  if (duplicateLookupError) {
    console.error("Duplicate lookup failed", duplicateLookupError.message);
  } else {
    const incomingTitleTokens = duplicateTokens(title);
    const incomingBodyTokens = duplicateTokens((title + " " + summary).slice(0, 1400));
    if (incomingTitleTokens.size >= 4) {
      const duplicate = (recentStories || []).filter((candidate: any) =>
        candidate.id !== existing?.id && candidate.source_url !== canonicalUrl
      ).map((candidate: any) => {
        const candidateTitleTokens = duplicateTokens(String(candidate.rewritten_title || candidate.title || ""));
        const candidateBodyTokens = duplicateTokens((String(candidate.title || "") + " " + String(candidate.original_summary || candidate.summary || "")).slice(0, 1400));
        const titleScore = tokenSimilarity(incomingTitleTokens, candidateTitleTokens);
        const bodyScore = tokenSimilarity(incomingBodyTokens, candidateBodyTokens);
        return { candidate, titleScore, bodyScore, score: Math.max(titleScore, bodyScore) };
      }).find((match: any) =>
        (match.titleScore >= 0.90 && match.bodyScore >= 0.58) ||
        (match.titleScore >= 0.96) ||
        (match.titleScore >= 0.82 && match.bodyScore >= 0.82)
      );
      if (duplicate) {
        const matched: any = duplicate.candidate;
        const state = matched.published ? "قبلاً منتشر شده" : matched.scheduled_at ? "در صف زمان‌بندی است" : "در صف بررسی است";
        await db.from("bot_activity").insert({
          event_type: "duplicate_detected", item_id: matched.id, actor: "telegram:" + userId,
          details: { incoming_title: title.slice(0, 240), matched_title: matched.rewritten_title || matched.title, similarity: Number(duplicate.score.toFixed(3)), window_hours: 48 },
        });
        await telegram("sendMessage", {
          chat_id: chatId,
          text: "⚠️ خبر مشابهی در ۴۸ ساعت اخیر پیدا شد و برای جلوگیری از تکرار ثبت نشد.\n\nخبر موجود: " + String(matched.rewritten_title || matched.title || "").slice(0, 250) + "\nوضعیت: " + state + "\n\nاگر این خبر به‌روزرسانی مهمی دارد، آن را با تیتر یا متن کامل‌تر دوباره بفرستید.",
          disable_web_page_preview: true,
        });
        return json({ ok: true, duplicate: true, matched_item_id: matched.id });
      }
    }
  }
  if (!title) {
    await telegram("sendMessage", { chat_id: chatId, text: "رسانه دریافت شد، اما عنوان خبر در کپشن نیست. لطفاً همان عکس یا ویدیو را با عنوان خبر در کپشن دوباره فوروارد کنید." });
    return json({ ok: true });
  }
  let imageUrl = metaImage;
  const videoFileId = String(videoMedia?.file_id || "").trim();

  if (!imageUrl && message.photo?.length) {
    try {
      const photo = message.photo[message.photo.length - 1];
      const fileInfo = await telegram("getFile", { file_id: photo.file_id });
      const filePath = String(fileInfo.result?.result?.file_path || "");
      if (!fileInfo.response.ok || !filePath || filePath.includes("..")) throw new Error("Telegram photo unavailable");
      const imageResponse = await fetch("https://api.telegram.org/file/bot" + botToken + "/" + filePath, { signal: AbortSignal.timeout(15000) });
      if (!imageResponse.ok) throw new Error("Could not download Telegram photo");
      const bytes = new Uint8Array(await imageResponse.arrayBuffer());
      if (bytes.length < 100 || bytes.length > 10 * 1024 * 1024) throw new Error("Photo size must be under 10 MB");
      const storagePath = "news-submissions/" + crypto.randomUUID() + ".jpg";
      const { error } = await db.storage.from("radin-graphics").upload(storagePath, bytes, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      imageUrl = db.storage.from("radin-graphics").getPublicUrl(storagePath).data.publicUrl;
    } catch (error) {
      console.error("Telegram photo handling failed", String(error));
    }
  }
  if (videoMedia?.file_id) {
    const coverCandidates = [...(videoMedia.cover || []), videoMedia.thumbnail, videoMedia.thumb].filter((x: any) => x?.file_id);
    coverCandidates.sort((a: any, b: any) => Number(a.width || 0) * Number(a.height || 0) - Number(b.width || 0) * Number(b.height || 0));
    const videoCover = coverCandidates[coverCandidates.length - 1];
    if (videoCover?.file_id) {
      try {
        const fileInfo = await telegram("getFile", { file_id: videoCover.file_id });
        const filePath = String(fileInfo.result?.result?.file_path || "");
        if (!fileInfo.response.ok || !filePath || filePath.includes("..")) throw new Error("Telegram video cover unavailable");
        const coverResponse = await fetch("https://api.telegram.org/file/bot" + botToken + "/" + filePath, { signal: AbortSignal.timeout(15000) });
        if (!coverResponse.ok) throw new Error("Could not download Telegram video cover");
        const bytes = new Uint8Array(await coverResponse.arrayBuffer());
        if (bytes.length < 100 || bytes.length > 10 * 1024 * 1024) throw new Error("Video cover size must be under 10 MB");
        const headerType = (coverResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
        const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
        const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
          bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
        const isGif = bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
        const contentType = isJpeg ? "image/jpeg" : isPng ? "image/png" : isWebp ? "image/webp" : isGif ? "image/gif" : headerType;
        if (!contentType.startsWith("image/")) throw new Error("Telegram video cover is not a supported image (content type: " + (headerType || "unknown") + ")");
        const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : contentType.includes("gif") ? "gif" : "jpg";
        const storagePath = "news-submissions/" + crypto.randomUUID() + "." + extension;
        const { error } = await db.storage.from("radin-graphics").upload(storagePath, bytes, { contentType, upsert: false });
        if (error) throw error;
        imageUrl = db.storage.from("radin-graphics").getPublicUrl(storagePath).data.publicUrl;
      } catch (error) {
        console.error("Telegram video cover handling failed", String(error));
      }
    }
  }
  if (!imageUrl && !textOnlyForward && !videoMedia?.file_id) {
    await telegram("sendMessage", { chat_id: chatId, text: "برای این خبر تصویر پیدا نشد. لطفاً عکس را همراه خبر فوروارد کنید.", disable_web_page_preview: true });
    return json({ ok: true });
  }

  const publishedAt = forwardedFromTelegram
    ? new Date(Number(message.date || Date.now() / 1000) * 1000).toISOString()
    : Number.isFinite(Date.parse(metaDate)) ? new Date(metaDate).toISOString()
    : new Date(Number(message.date || Date.now() / 1000) * 1000).toISOString();
  const posterChoiceToken=crypto.randomUUID().replace(/-/g,"").slice(0,12);
  let itemId = existing?.id;
  if (!itemId) {
    const { data: inserted, error } = await db.from("news_items").insert({
      category: "عمومی",
      poster_style:"pending",economic_image_layout:"standard",poster_choice_token:posterChoiceToken,
      title,
      summary: summary || null,
      original_title: title,
      original_summary: summary || null,
      image_url: imageUrl || null,
      telegram_chat_id: Number(chatId),
      telegram_preview_message_id: null,
      video_file_id: videoFileId || null,
      source_url: canonicalUrl,
      source_name: sourceName,
      source_type: forwardedFromTelegram ? "telegram" : (sourceUrl ? "website" : "telegram"),
      pub_date: publishedAt,
      published: false,
      review_status: "pending",
    }).select("id").single();
    if (error) {
      console.error("Manual news insert failed", error.message);
      await telegram("sendMessage", { chat_id: chatId, text: "ثبت خبر انجام نشد. لطفاً دوباره تلاش کنید." });
      return json({ ok: true });
    }
    itemId = inserted.id;
  } else {
    const { error } = await db.from("news_items").update({
      poster_style:"pending",economic_image_layout:"standard",poster_choice_token:posterChoiceToken,telegram_preview_message_id:null,
      title, summary: summary || null, image_url: imageUrl || null, telegram_chat_id: Number(chatId), video_file_id: videoFileId || null, source_name: sourceName,
      original_title: title, original_summary: summary || null, source_type: forwardedFromTelegram ? "telegram" : (sourceUrl ? "website" : "telegram"),
      pub_date: publishedAt, review_status: "pending", graphic_image_url: null, original_image_url: null, updated_at: new Date().toISOString(),
    }).eq("id", itemId).eq("published", false);
    if (error) {
      await telegram("sendMessage", { chat_id: chatId, text: "به‌روزرسانی خبر انجام نشد. لطفاً بررسی کنید." });
      return json({ ok: true });
    }
  }

  await db.from("bot_activity").insert({event_type:"received",item_id:itemId,actor:"telegram",details:{title,source:sourceName}});
  if(isAdmin&&message.chat.type==="private"&&videoFileId){await telegram("sendMessage",{chat_id:chatId,...telegramSubtitleOffer(itemId)});return json({ok:true});}
  if(forwardedFromTelegram)try{await telegram("sendMessage",{chat_id:chatId,text:"برای ساخت اینفوگرافیک مستقل از محتوای همین خبر، دکمهٔ زیر را بزنید؛ خروجی جداگانه ساخته می‌شود و در کانال منتشر نمی‌شود. این گزینه مصرف اعتبار طراحی دارد.",reply_markup:{inline_keyboard:[[{text:"📊 اینفوگرافیک خلاقانه AI",callback_data:"insta:export:"+itemId+":i"}]]}});}catch{console.warn("infographic_offer_not_delivered");}
  const languageSample=[manualText,title,summary].filter(Boolean).join(" ").normalize("NFKC");
  const normalizedLanguageSample=languageSample.toLowerCase().replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[ۀة]/g,"ه");
  const languageTokens=normalizedLanguageSample.match(/[\p{L}]+/gu)||[];
  const persianMarkers=new Set(["از","در","به","که","برای","این","آن","یک","است","هست","بود","شد","شده","می","نمی","خواهد","کرد","کرده","گفت","اعلام","ایران","تهران","کشور","امروز","گزارش","وزارت","دارد","داده","فوری","زلزله","انفجار","خبرنگار","می‌شود","نمی‌شود"]);
  const arabicMarkers=new Set(["فی","من","على","إلى","هذا","هذه","الذی","التی","أن","إن","قال","قالت","أعلن","أعلنت","أكد","الرئیس","الوزیر","الجیش","الإیرانی","الأمریکی","الخبر","الآن","بعد","قبل","بیان","وأضاف"]);
  const persianScore=languageTokens.filter((word)=>persianMarkers.has(word)).length+(languageSample.match(/[پچژگک\u06cc]/g)||[]).length*2;
  const arabicScore=languageTokens.filter((word)=>arabicMarkers.has(word)).length;
  const latinCount=(languageSample.match(/[A-Za-z]/g)||[]).length;
  const arabicScriptCount=(languageSample.match(/[\u0600-\u06FF]/g)||[]).length;
  const isPersianCaption=persianScore>arabicScore&&latinCount<=arabicScriptCount;
  if(isPersianCaption){
    const {error:languageUpdateError}=await db.from("news_items").update({telegram_translation_language:null,telegram_generate_graphic:true,telegram_preview_message_id:null,updated_at:new Date().toISOString()}).eq("id",itemId).eq("published",false);
    if(languageUpdateError){
      await telegram("sendMessage",{chat_id:chatId,text:"کپشن فارسی تشخیص داده شد، اما ثبت زبان ناموفق بود. لطفاً خبر را دوباره فوروارد کنید."});
      return json({ok:true});
    }
    await db.from("bot_activity").insert({event_type:"language_detected",item_id:itemId,actor:"telegram",details:{language:"fa",translation_skipped:true}});
    await offerPosterChoice(itemId,chatId,posterChoiceToken);
    return json({ok:true});
  }
  const optionKeyboard={inline_keyboard:[
    [{text:"🇸🇦 ترجمه عربی به فارسی",callback_data:"processnews:"+itemId+":ar"}],
    [{text:"🇬🇧 ترجمه انگلیسی به فارسی",callback_data:"processnews:"+itemId+":en"}],
    [{text:"بدون ترجمه، متن اصلی",callback_data:"processnews:"+itemId+":none"}]
  ]};
  await db.from("bot_activity").insert({event_type:"language_detected",item_id:itemId,actor:"telegram",details:{language:"non_fa",translation_choices_shown:true}});
  await telegram("sendMessage",{chat_id:chatId,text:"کپشن غیر فارسی تشخیص داده شد. زبان متن را برای ترجمه و آماده‌سازی پیش‌نمایش انتخاب کنید:",reply_markup:optionKeyboard});
  return json({ok:true});
});

// Keep a recognizable, plain-text story label even if its title is not fit for a cover.
function headlineStoryLabel(item:any):string {
  const clean=(value:unknown)=>String(value??"").replace(/[\u202A-\u202E\u2066-\u2069]/gu,"").replace(/https?:\/\/\S+/giu,"").replace(/\s+/gu," ").trim();
  const clip=(s:string,n:number)=>Array.from(s).length>n?Array.from(s).slice(0,n).join("")+"…":s;
  const title=clean(item.title||item.rewritten_title);
  const summary=clean(item.summary);
  const lead=title&&summary.startsWith(title)?summary.slice(title.length).trim():summary;
  return "خبر: "+clip(title||lead||"بدون تیتر",105)+(title&&lead&&lead!==title?"\nخلاصه: "+clip(lead,125):"")+"\nشناسه خبر: "+String(item.id).slice(0,8);
}
