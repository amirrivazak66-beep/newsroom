import { watermarkAsset } from '../_shared/media-watermark.mjs';
import {NEWS_SOURCE_POLICY_VERSION,blockedNewsSource} from "../_shared/news-source-policy.mjs";
import {researchInfographic,validateResearchArtifact,researchBotCaption,recoverResearchDiagnostic} from "./research.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.57.0";
import {budgetedAiFetch} from "../_shared/ai.ts";
import {loadTrialBrand} from "../_shared/trial-branding.mjs";
import {infographicSource,sourceInfographicPlan,generateInfographic} from "./infographic.mjs";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!url||!key||!secret)return json({error:'Server configuration missing'},500);
 if(req.headers.get('x-radin-telegram-secret')!==secret)return json({error:'Unauthorized'},401);
 let body:any;try{body=await req.json();}catch{return json({error:'Invalid JSON'},400);}
 const id=String(body?.id||'');if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))return json({error:'شناسه خبر معتبر نیست.'},400);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:item,error}=await db.from('news_items').select('id,title,original_title,rewritten_title,original_summary,summary,rewritten_text,telegram_chat_id,source_type,source_name,source_url,review_status,updated_at,pub_date').eq('id',id).maybeSingle();
 if(error||!item)return json({error:'خبر پیدا نشد.'},404);
 if(item.review_status==='rejected')return json({error:'خبر ردشده قابل طراحی نیست.'},409);
 let phase="brand";
 try{
  const brand=await loadTrialBrand(db,item.telegram_chat_id,[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462']);
  const title=infographicSource(item.original_title||item.title).slice(0,180);
  const sourceRaw=[title,item.original_summary||item.summary||item.rewritten_text].filter(Boolean).join('\n');
  const source=infographicSource(sourceRaw);
  if(blockedNewsSource({url:item.source_url,title:item.source_name,text:sourceRaw}))return json({error:'این خبر به منبع ممنوع منتسب است؛ نسخه‌ای از منبع مجاز ارسال کنید.'},409);
  if(source.length<15)return json({error:'موضوع کپشن برای تحقیق وب مشخص نیست؛ عنوان کامل‌تری بفرستید.'},422);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('infographic-v3-web\n'+NEWS_SOURCE_POLICY_VERSION+'\n'+source+'\n'+(item.pub_date||'')+'\n'+(brand?brand.telegram_user_id+':'+brand.updated_at:'unbranded'))))).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,32);
  const path='infographics/'+id+'-'+fingerprint+'.jpg';
  phase="research_cache";
  const {data:cacheRow,error:cacheError}=await db.from('infographic_research_cache').select('research').eq('fingerprint',fingerprint).eq('item_id',id).maybeSingle();
  if(cacheError)throw new Error('تحقیق وب: خواندن منابع ذخیره‌شده انجام نشد.');
  let research:any=validateResearchArtifact(cacheRow?.research);
  const manifestReady=Boolean(research);
  const cached=await db.storage.from('radin-graphics').download(path);
  if(cached.data&&cached.data.size>1000&&research){const {data}=db.storage.from('radin-graphics').getPublicUrl(path);return json({ok:true,infographic_url:await watermarkAsset(id,data.publicUrl),caption:researchBotCaption(title,research),research,cached:true,width:1024,height:1536});}
  return json({error:'برای ساخت یا تحقیق تازه، از دکمهٔ اینفوگرافیک از بنر و آلبوم وارد شوید و هزینهٔ همان مرحله را تأیید کنید.',code:'explicit_stage_consent_required'},409);
 }catch(e){const message=e instanceof Error?e.message:'';console.error('infographic_failed',{itemId:id,phase,error_code:/ai_budget/.test(message)?'budget':/timeout|timed out/i.test(message)?'timeout':'failed'});const safe=/^(?:کلید|متن|نکات|طراحی|اعتبار|ذخیره|فایل|تحقیق|منابع|مدل|پاسخ)/.test(message)?message:message==='trial_brand_setup_required'?'ابتدا برند خود را با /brand کامل کنید.':/ai_budget/.test(message)?'سقف مصرف هوش مصنوعی این حساب رسیده است.':phase==='image'?'ارتباط با سرویس طراحی تصویر کامل نشد؛ دوباره تلاش کنید.':phase==='research'?'تحقیق وب کامل نشد؛ دوباره تلاش کنید.':'بررسی برند یا ذخیره فایل کامل نشد؛ دوباره تلاش کنید.';try{await db.from('bot_activity').insert({event_type:'infographic_failed',item_id:id,actor:'infographic_export',details:{phase,reason:safe}});}catch{}return json({error:safe},409);}
});
