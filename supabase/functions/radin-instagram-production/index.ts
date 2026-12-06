import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {activeAssistantIds} from '../_shared/assistant-access.mjs';
import {budgetedAiFetch} from '../_shared/ai.ts';
import {executePosterRead,recoverStoredPosterCopy} from './core.mjs';
import {executePosterRender} from './render.ts';
import {deliverApprovedArtwork} from './approved-artwork.ts';
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!key||!base)return json({error:'server_configuration_missing'},503);
 const paired=Boolean(secret&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===secret);
 let db:any=null;
 let cronMode=false;if(!paired&&req.headers.get('x-radin-cron-secret')){db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});const c=await db.rpc('verify_radin_cron_secret',{candidate:req.headers.get('x-radin-cron-secret')});cronMode=!c.error&&c.data===true;}
 if(!paired&&!cronMode)return json({error:'Unauthorized'},401);
 db??=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;try{const text=await req.text();if(text.length>2000)return json({error:'request_too_large'},413);body=JSON.parse(text);}catch{return json({error:'invalid_json'},400);}
 if(!Number.isSafeInteger(body.actor)||!['quote','status','read','render','apply','direct','watermark','approved_artwork'].includes(body.action)||!/^[a-f0-9-]{36}$/i.test(body.id||''))return json({error:'invalid_action'},400);
 if(cronMode&&!['render','status','approved_artwork'].includes(body.action))return json({error:'saved_work_only_maintenance'},403);
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'269401462','9129058355'],staff=[...owners,...await activeAssistantIds(db)];if(!staff.includes(String(body.actor)))return json({error:'access_denied'},403);
 if(body.action==='approved_artwork'&&!owners.includes(String(body.actor)))return json({error:'owner_required'},403);
 const r=await db.rpc('instagram_production_action',{p_actor:body.actor,p_action:body.action==='approved_artwork'?'status':body.action,p_id:body.id,p_count:body.count||1,p_owner:owners.includes(String(body.actor))});if(r.error||!r.data)return json({error:'production_unavailable'},503);if(r.data.error)return json(r.data,409);
 if(body.action==='approved_artwork'){try{return json(await deliverApprovedArtwork({db,job:r.data.job,botToken:Deno.env.get('BOT_TOKEN')||''}));}catch(e){return json({error:/^[a-z0-9_]+$/.test(e.message)?e.message:'approved_artwork_failed'},409);}}
 if(body.action==='status'&&await recoverStoredPosterCopy(db,r.data.job)){
  const fresh=await db.rpc('instagram_production_action',{p_actor:body.actor,p_action:'status',p_id:body.id,p_count:1,p_owner:owners.includes(String(body.actor))});if(fresh.error||fresh.data?.error)return json({error:fresh.data?.error||'production_status_unavailable'},503);r.data=fresh.data;
  if(cronMode&&body.notify===true&&r.data.job?.state==='review')await fetch('https://api.telegram.org/bot'+Deno.env.get('BOT_TOKEN')+'/sendMessage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:r.data.job.actor_id,text:'📝 متن همین درخواست از پاسخ ذخیره‌شده بازیابی شد؛ خواندن پولی تکرار نشد. برای دیدن متن و تأیید ساخت پوستر، دکمهٔ زیر را بزنید. خبر منتشر نشده است.',reply_markup:{inline_keyboard:[[{text:'📝 نمایش متن بازیابی‌شده و تأیید ساخت',callback_data:'igp:status:'+r.data.job.id}]]}}),signal:AbortSignal.timeout(15000)});
 }
 if(r.data.execute&&!r.data.reused){
  if(r.data.execute==='read')await executePosterRead({db,job:r.data.job,key:Deno.env.get('OPENAI_API_KEY')||'',request:(url,options)=>budgetedAiFetch(db,r.data.job.item_id,url,options,'openai')});
  else await executePosterRender({db,job:r.data.job,botToken:Deno.env.get('BOT_TOKEN')||''});
  const s=await db.rpc('instagram_production_action',{p_actor:body.actor,p_action:'status',p_id:body.id,p_count:1,p_owner:owners.includes(String(body.actor))});if(s.error)return json({error:'production_status_unavailable'},503);if(s.data?.job)delete s.data.job.provider_receipt;
  if(cronMode&&body.notify===true&&s.data?.job?.state==='ready'){const job=s.data.job;await fetch('https://api.telegram.org/bot'+Deno.env.get('BOT_TOKEN')+'/sendMessage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:job.actor_id,text:'🎨 پوستر از متن ذخیره‌شده بازیابی و آماده شد. خواندن پولی تکرار نشد؛ خبر منتشر نشده است.',reply_markup:{inline_keyboard:[[{text:'✅ استفاده از خروجی و نمایش تأیید صف',callback_data:'igp:apply:'+job.id}],[{text:'🔄 وضعیت همین درخواست',callback_data:'igp:status:'+job.id}]]}}),signal:AbortSignal.timeout(15000)});}
  return json({job:s.data?.job,error:s.data?.error});
 }
 // Provider raw receipts remain service-side; never expose keys or image data to Telegram.
 if(r.data.job)delete r.data.job.provider_receipt;
 return json(r.data);
});
