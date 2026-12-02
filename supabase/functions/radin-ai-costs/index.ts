import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.57.0";
import {authorizeWebAdmin} from "../_shared/auth.ts";
import {aiCostRange} from "../_shared/ai-cost-report.mjs";
const headers={'access-control-allow-origin':'https://amirrivazak66-beep.github.io','access-control-allow-headers':'authorization,apikey,content-type,x-client-info','access-control-allow-methods':'POST,OPTIONS','content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await authorizeWebAdmin(db,req.headers.get('authorization')||'');
 if(!auth.ok)return json({error:auth.error},auth.status);
 try{
  const raw=await req.text();if(raw.length>12000)return json({error:'request_too_large'},413);
  const body=JSON.parse(raw||'{}');
  if(body.action==='settings'){
   if(!Number.isFinite(body.fx_toman)||!Array.isArray(body.rates)||body.rates.some(r=>typeof r.task!=='string'||r.unit_usd!==null&&(!Number.isFinite(r.unit_usd)||r.unit_usd<0||r.unit_usd>100)))return json({error:'invalid_settings'},400);
   const {error}=await db.rpc('update_ai_cost_settings',{p_fx:body.fx_toman,p_rates:body.rates});
   if(error)return json({error:'settings_save_failed'},400);
  }else if(body.action==='topup'){
   if(!Number.isFinite(body.amount_usd)||body.amount_usd<=0||body.amount_usd>10000||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.request_id||''))return json({error:'invalid_topup'},400);
   const {error}=await db.from('ai_cost_topups').upsert({id:body.request_id,amount_usd:body.amount_usd,actor:auth.actor},{onConflict:'id',ignoreDuplicates:true});
   if(error)return json({error:'topup_save_failed'},503);
  }else if(body.action&&body.action!=='report')return json({error:'invalid_action'},400);
  let range=aiCostRange(body.period==='today'?'today':body.period==='month'?'month':'charge');
  if(body.from||body.until){if(!body.from||!body.until||!Number.isFinite(Date.parse(body.from))||!Number.isFinite(Date.parse(body.until)))return json({error:'invalid_range'},400);range={p_from:new Date(body.from).toISOString(),p_until:new Date(body.until).toISOString()};}
  const {data,error}=await db.rpc('ai_cost_report',range);
  return error?json({error:'report_failed'},503):json(data);
 }catch{return json({error:'invalid_request'},400);}
});
