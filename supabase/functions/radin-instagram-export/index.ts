import { watermarkAsset } from '../_shared/media-watermark.mjs';
import { loadTrialBrand, buildTrialBrandSvg } from "../_shared/trial-branding.mjs";
import { generateStoryArt, generateCreativeCover, STORY_ART_MODEL } from "./story-art.mjs";
import { summarizeStory, validateStorySummary, STORY_SUMMARY_MODEL } from "./story-summary.mjs";
import { budgetedAiFetch } from "../_shared/ai.ts";
import { buildStorySvg } from "./story-template.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { Resvg, initWasm } from "npm:@resvg/resvg-wasm@2.6.2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

let wasmReady: Promise<void> | null = null;
async function ensureWasm() {
  if(!wasmReady)wasmReady=(async()=>{
    const response=await fetch("https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm",{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error("SVG renderer initialization failed");
    await initWasm(await response.arrayBuffer());
  })().catch(error=>{wasmReady=null;throw error;});
  await wasmReady;
}
let fontBuffers: Uint8Array[] = [];
let fontsReady: Promise<void> | null = null;
async function ensureFonts() {
  if(fontBuffers.length)return;
  if(!fontsReady)fontsReady=(async()=>{
    const urls=["https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-Regular.ttf","https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-Bold.ttf"];
    const loaded=await Promise.all(urls.map(async url=>{
      const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw new Error("Could not load Persian font");
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length<20000)throw new Error("Persian font file is invalid");
      return bytes;
    }));
    fontBuffers=loaded;
  })().catch(error=>{fontsReady=null;throw error;});
  await fontsReady;
}

function escSvg(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function cleanCaptionPart(value: unknown) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/https?:\/\/[^\s<>]+|www\.[^\s<>]+|(?:t\.me|telegram\.me)\/[^\s<>]+/gi, " ")
    .replace(/@[a-z0-9_]{3,}/gi, " ")
    .replace(/(?:^|\n)\s*(?:منبع(?:\s+خبر)?|source|لینک(?:\s+خبر)?|آدرس)\s*[:：-].*$/gim, " ")
    .split(/\s+/)
    .filter((token) => token && !/^[\p{Extended_Pictographic}\p{M}\u200d\ufe0f]+$/u.test(token))
    .join(" ")
    .replace(/\s+([،؛,.!?؟])/g, "$1")
    .replace(/([،؛,.!?؟]){2,}/g, "$1")
    .trim();
}

function buildCaption(title: string, body: string, limit=2200) {
  if (!body) return title.slice(0, limit);
  const maxBody = Math.max(0, limit - title.length - 2);
  if (body.length <= maxBody) return title + "\n\n" + body;
  const shortened = body.slice(0, maxBody);
  const lastSpace = shortened.lastIndexOf(" ");
  const cutAt = lastSpace > maxBody * 0.65 ? lastSpace : shortened.length;
  return title + "\n\n" + shortened.slice(0, cutAt).trimEnd() + "…";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const expectedSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
  const suppliedSecret = req.headers.get("x-radin-telegram-secret") || "";
  const cronSecret = Deno.env.get("RADIN_CRON_SECRET") || "";
  const internalAuthorized = Boolean(cronSecret) && req.headers.get("x-radin-cron-secret") === cronSecret;
  if (!internalAuthorized && (!expectedSecret || suppliedSecret.length !== expectedSecret.length || suppliedSecret !== expectedSecret)) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Server is not configured" }, 500);

  let body: any;
  try {
    body = await req.json();
  } catch {
    const internalItemId = internalAuthorized ? new URL(req.url).searchParams.get("item_id") : null;
    if (!internalItemId) return json({ error: "Invalid JSON" }, 400);
    body = { id: internalItemId, variant: Number(new URL(req.url).searchParams.get("variant") || 0), mode: new URL(req.url).searchParams.get("mode") || "template" };
  }

  const mode = body?.mode || "template";
  if(!["template","creative"].includes(mode))return json({error:"روش طراحی نامعتبر است."},400);
  const variant = body?.variant === undefined ? 0 : Number(body.variant);
  if(!Number.isInteger(variant) || variant < 0 || variant > 2)return json({error:"قالب کاور نامعتبر است."},400);
  const itemId = String(body?.id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId)) {
    return json({ error: "شناسه خبر معتبر نیست." }, 400);
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: item, error: itemError } = await db
    .from("news_items")
    .select("id,title,rewritten_title,summary,original_summary,rewritten_text,graphic_image_url,image_url,original_image_url,pub_date,updated_at,telegram_chat_id")
    .eq("id", itemId)
    .maybeSingle();

  if (itemError || !item) return json({ error: "خبر پیدا نشد." }, 404);


  let trialBrand:any=null;
  try{trialBrand=await loadTrialBrand(db,item.telegram_chat_id,[...(Deno.env.get("ADMIN_USER_IDS")||"").split(","),"9129058355","269401462"]);}catch{return json({error:"ابتدا برند اختصاصی خود را در ربات با /brand کامل کنید."},409);}
  const cleanTitle = cleanCaptionPart(item.rewritten_title || item.title);
  if (!cleanTitle) return json({ error: "تیتر خبر خالی است؛ برای خروجی اینستاگرام تیتر لازم است." }, 409);

  let graphicUrl: URL;
  try {
    graphicUrl = new URL(String(item.original_image_url || item.image_url || ""));
  } catch {
    return json({ error: "تصویر اصلی خبر برای ساخت استوری در دسترس نیست." }, 422);
  }
  const projectHost = new URL(supabaseUrl).host;
  if (graphicUrl.host !== projectHost || !graphicUrl.pathname.includes("/storage/v1/object/public/radin-graphics/")) {
    return json({ error: "فایل پوستر در فضای ذخیره‌سازی عمومی رادین پیدا نشد." }, 422);
  }

  try {
    const imageResponse = await fetch(graphicUrl, { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!imageResponse.ok) throw new Error("Could not load the approved poster");
    const imageType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp"].includes(imageType)) {
      throw new Error("Approved poster must be PNG, JPEG, or WebP");
    }
    const imageBytes = new Uint8Array(await imageResponse.arrayBuffer());
    if (imageBytes.byteLength < 100 || imageBytes.byteLength > 20 * 1024 * 1024) {
      throw new Error("Approved poster size is outside the supported range");
    }

    const imageData = "data:" + imageType + ";base64," + toBase64(imageBytes);
    const bodyText = cleanCaptionPart(item.rewritten_text || item.summary || item.original_summary);
    const artFingerprint = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(cleanTitle + "\n" + bodyText + (trialBrand ? "\nbrand:"+trialBrand.telegram_user_id+":"+trialBrand.updated_at : ""))))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,24);
    const artPath = "instagram/story-art/" + item.id + "-" + artFingerprint + "-hq95.jpg";
    const artPromise = mode === "creative" || trialBrand ?  Promise.resolve("") : (async () => {
      const cached = await db.storage.from("radin-graphics").download(artPath);
      if(cached.data && cached.data.size > 100) return "data:image/jpeg;base64," + toBase64(new Uint8Array(await cached.data.arrayBuffer()));
      const generated = await generateStoryArt({
      title: cleanTitle, summary: bodyText,
      apiKey: Deno.env.get("OPENAI_API_KEY") || "",
      request: (url: string, options: RequestInit) => budgetedAiFetch(db,item.id,url,options),
      record: async ({status,usage = {}}: any) => {
        const {error} = await db.from("ai_usage_events").insert({
          item_id:item.id,provider:"openai",model:STORY_ART_MODEL,task:"story_background",status,
          input_tokens:usage.input_tokens ?? null,output_tokens:usage.output_tokens ?? null,
          cost_known:false,estimated_cost_usd:null,raw_usage:usage,
        });
        if(error)console.error("story_background_usage_log_failed");
      },
    });
      const raw = atob(generated.split(",")[1]);
      const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
      const saved = await db.storage.from("radin-graphics").upload(artPath,bytes,{contentType:"image/jpeg",upsert:true});
      if(saved.error)throw new Error("ذخیره پس‌زمینه استوری ناموفق بود.");
      return generated;
    })();
    const summaryPath = "instagram/reel-text/" + item.id + "-" + artFingerprint + ".json";
    const summaryPromise = (async () => {
      const cached = await db.storage.from("radin-graphics").download(summaryPath);
      if(cached.data){
        try { const value=JSON.parse(await cached.data.text());if(validateStorySummary(value.summary))return value.summary as string; }catch{}
      }
      // Reuse an already completed Gemini summary only if the item has not changed since it was generated.
      if(item.updated_at){
        const previous = await db.from("ai_usage_events").select("raw_usage")
          .eq("item_id",item.id).eq("task","story_summary").eq("status","succeeded")
          .gte("created_at",item.updated_at).order("created_at",{ascending:false}).limit(1).maybeSingle();
        const prior = previous.data?.raw_usage;
        if(validateStorySummary(prior?.summary) && (!prior.content_fingerprint || prior.content_fingerprint === artFingerprint))return prior.summary as string;
      }
      const summary = await summarizeStory({
      title: cleanTitle, body: bodyText,
      apiKey: Deno.env.get("GEMINI_API_KEY") || "",
      request: (url: string, options: RequestInit) => budgetedAiFetch(db, item.id, url, options),
      record: async ({status, model = STORY_SUMMARY_MODEL, usage = {}}: any) => {
        const {error} = await db.from("ai_usage_events").insert({
          item_id: item.id, provider: "gemini", model,
          task: "story_summary", status,
          input_tokens: usage.promptTokenCount ?? null,
          output_tokens: usage.candidatesTokenCount ?? null,
          cost_known: false, estimated_cost_usd: null, raw_usage: {...usage,content_fingerprint:artFingerprint},
        });
        if(error) console.error("story_summary_usage_log_failed");
      },
    });
      const saved = await db.storage.from("radin-graphics").upload(summaryPath,JSON.stringify({summary}),{contentType:"application/json",upsert:true});
      if(saved.error)console.error("reel_summary_cache_failed");
      return summary;
    })();
    const completed = await Promise.allSettled([artPromise,summaryPromise,ensureWasm(),mode === "creative" && !trialBrand ? Promise.resolve() : ensureFonts()]);
    for(const result of completed)if(result.status === "rejected")throw result.reason;
    const artData = (completed[0] as PromiseFulfilledResult<string>).value;
    const storySummary = (completed[1] as PromiseFulfilledResult<string>).value;
    let svg: string;
    if(mode === "creative") {
      const creativePath = "instagram/creative/" + item.id + "-" + artFingerprint + ".jpg";
      const cached = await db.storage.from("radin-graphics").download(creativePath);
      let creativeData: string;
      if(cached.data && cached.data.size > 100)creativeData="data:image/jpeg;base64,"+toBase64(new Uint8Array(await cached.data.arrayBuffer()));
      else {
        creativeData=await generateCreativeCover({title:cleanTitle,summary:storySummary,imageData,
          brand:trialBrand,
          apiKey:Deno.env.get("OPENAI_API_KEY")||"",
          request:(url:string,options:RequestInit)=>budgetedAiFetch(db,item.id,url,options),
          record:async({status,usage={}}:any)=>{
            const {error}=await db.from("ai_usage_events").insert({item_id:item.id,provider:"openai",model:STORY_ART_MODEL,task:"creative_reel_cover",status,cost_known:false,estimated_cost_usd:null,raw_usage:usage});
            if(error)console.error("creative_cover_usage_log_failed");
          },
        });
        const raw=atob(creativeData.split(",")[1]);
        const saved=await db.storage.from("radin-graphics").upload(creativePath,Uint8Array.from(raw,c=>c.charCodeAt(0)),{contentType:"image/jpeg",upsert:true});
        if(saved.error)throw new Error("ذخیره کاور خلاقانه ناموفق بود.");
      }
      svg='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><image href="'+creativeData+'" width="1080" height="1920" preserveAspectRatio="xMidYMid slice"/></svg>';
    } else svg = buildStorySvg({imageData, title: cleanTitle, summary: storySummary, artData, variant});

    if(trialBrand && mode!=="creative")svg=buildTrialBrandSvg({brand:trialBrand,imageData,title:cleanTitle,summary:storySummary,height:1920});
    if(trialBrand && mode==="creative")svg=svg.replace('</svg>','<rect x="850" y="70" width="170" height="130" rx="15" fill="#fff"/><image href="'+trialBrand.logoData+'" x="860" y="80" width="150" height="110" preserveAspectRatio="xMidYMid meet"/></svg>');
    const storyPng = new Resvg(svg, {
      fitTo: { mode: "width", value: 1080 },
      font: { fontBuffers, defaultFontFamily: "Vazirmatn", sansSerifFamily: "Vazirmatn", loadSystemFonts: false },
      languages: ["fa", "en"],
      textRendering: 1,
    }).render().asPng();

    if (storyPng.length < 10000) throw new Error("Story rendering produced an incomplete image");

    const storagePath = "instagram/story/" + item.id + "-reel-v5-" + mode + "-" + variant + "-" + Date.now() + "-1080x1920.png";
    const { error: uploadError } = await db.storage
      .from("radin-graphics")
      .upload(storagePath, storyPng, { contentType: "image/png", upsert: true });
    if (uploadError) throw new Error("Could not save the Story image");

    const { data: storyPublic } = db.storage.from("radin-graphics").getPublicUrl(storagePath);
    if(!trialBrand)storyPublic.publicUrl=await watermarkAsset(item.id,storyPublic.publicUrl);
    const caption = buildCaption(cleanTitle, bodyText,trialBrand?2200-trialBrand.channel_tag.length-2:2200)+(trialBrand?"\n\n"+trialBrand.channel_tag:"");

    return json({
      ok: true,
      id: item.id,
      reel_cover_url: storyPublic.publicUrl,
      template: mode === "creative" ? "creative_ai" : ["editorial","framed","spotlight"][variant],
      story_image_url: storyPublic.publicUrl,
      caption,
      story_summary: storySummary,
      reel: { width: 1080, height: 1920, ratio: "9:16" },
      story: { width: 1080, height: 1920, ratio: "9:16" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    console.error("Instagram asset export failed", { itemId, error: message });
    return json({ error: "ساخت بسته اینستاگرام ناموفق بود: " + message.slice(0, 240) }, 500);
  }
});

