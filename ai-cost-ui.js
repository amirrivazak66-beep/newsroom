/* Private reports are fetched through the server's existing MFA + admin-session checks. */
(function(root){
 'use strict';
 const fa=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(Number(n)||0);
 const usd=n=>Number(n||0).toFixed(5);
 const el=(tag,text,props={})=>{const node=document.createElement(tag);if(text!==null)node.textContent=text;Object.assign(node,props);return node;};
 let report=null,pendingTopup=null,loadVersion=0;
 const container=()=>document.getElementById('aiCostReport');
 async function request(body){const {data,error}=await root.sb.functions.invoke('radin-ai-costs',{body});if(error||data?.error)throw Error('دریافت یا ذخیرهٔ گزارش انجام نشد؛ اتصال و نشست ورود مدیر را بررسی کنید.');return data;}
 function range(){if(document.getElementById('aiCostPeriod').value==='charge')return {period:'charge'};const start=document.getElementById('aiCostFrom').value,end=document.getElementById('aiCostUntil').value;if(!start||!end||start>end)throw Error('بازهٔ تاریخ معتبر نیست.');return {from:start+'T00:00:00Z',until:new Date(Date.parse(end+'T00:00:00Z')+86400000).toISOString()};}
 function render(data){
  report=data;const target=container();target.replaceChildren();
  target.append(el('p','کل برآورد: $'+usd(data.total_usd)+' | '+fa(data.total_toman)+' تومان | '+fa(data.total_rial)+' ریال',{className:'notice'}));
  const c=data.credit;
  const date=value=>value?new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(value)):'—';
  target.append(el('p','شروع حافظهٔ شارژ: '+date(c.since)+' — مصرف از شارژ: $'+usd(c.estimated_spend_usd)+' | '+fa(c.estimated_spend_toman)+' تومان',{className:'sub'}));
  target.append(el('p','شارژهای اعلام‌شده: $'+usd(c.reported_topups_usd)+' — ماندهٔ محاسباتی از زمان ثبت شارژ: $'+usd(c.estimated_remaining_usd)+' | '+fa(c.estimated_remaining_toman)+' تومان | '+fa(c.estimated_remaining_rial)+' ریال'+(c.unpriced_events?' — '+fa(c.unpriced_events)+' مورد نامشخص در مانده کسر نشده است.':''),{className:'sub'}));
  const wrap=el('div',null,{className:'ai-cost-scroll'}),table=el('table',null,{className:'ai-cost-table'}),head=el('tr',null);
  for(const title of ['کار','تعداد درخواست','موفق / ناموفق','کل دلار','کل تومان','جمع ریال','هر درخواست دلار','هر درخواست تومان','نامشخص'])head.append(el('th',title));
  const thead=el('thead',null);thead.append(head);table.append(thead);const tbody=el('tbody',null);
  for(const row of data.rows||[]){const tr=el('tr',null);for(const value of [row.label,fa(row.requests),fa(row.completed)+' / '+fa(row.failed),'$'+usd(row.usd),fa(row.toman),fa(row.rial),row.unit_usd==null?'—':'$'+usd(row.unit_usd),row.unit_toman==null?'—':fa(row.unit_toman),fa(row.unpriced)])tr.append(el('td',value));tbody.append(tr);}
  if(!data.rows?.length){const td=el('td','هنوز عملیاتی در این بازه ثبت نشده است.',{colSpan:9}),tr=el('tr',null);tr.append(td);tbody.append(tr);}
  table.append(tbody);wrap.append(table);target.append(wrap);
  target.append(el('h4','حافظهٔ شارژها'));
  for(const t of data.topups||[])target.append(el('p',date(t.recorded_at)+' — شارژ $'+usd(t.amount_usd)+' | '+fa(t.toman)+' تومان | '+fa(t.rial)+' ریال — نرخ دلار: '+fa(t.fx_toman)+' تومان',{className:'sub'}));
  target.append(el('h4','ریز هزینهٔ هر کار (جدیدترین ۱۰۰ عملیات از '+fa(data.history_count)+' عملیات؛ همهٔ سوابق در حافظه حفظ می‌شوند)'));
  const historyWrap=el('div',null,{className:'ai-cost-scroll'}),historyTable=el('table',null,{className:'ai-cost-table'}),historyHead=el('tr',null);
  for(const title of ['تاریخ و ساعت ایران','کار','فی دلار','جست‌وجوی وب دلار','جمع دلار','جمع تومان','جمع ریال','مبنای هزینه'])historyHead.append(el('th',title));
  const historyThead=el('thead',null);historyThead.append(historyHead);historyTable.append(historyThead);const historyBody=el('tbody',null);
  for(const entry of data.history||[]){const tr=el('tr',null);for(const value of [date(entry.created_at),entry.label,entry.unit_usd==null?'نامشخص':'$'+usd(entry.unit_usd),entry.web_unpriced?'نامشخص':entry.web_usd==null?'—':'$'+usd(entry.web_usd),entry.usd==null?'نامشخص':'$'+usd(entry.usd),entry.usd==null?'نامشخص':fa(entry.toman),entry.usd==null?'نامشخص':fa(entry.rial),entry.report_basis==='usage_estimate'?'برآورد usage':'نرخ تخمینی'])tr.append(el('td',value));historyBody.append(tr);}
  if(!data.history?.length){const tr=el('tr',null);tr.append(el('td','از این شارژ هنوز هزینه‌ای در بازه ثبت نشده است.',{colSpan:8}));historyBody.append(tr);}
  historyTable.append(historyBody);historyWrap.append(historyTable);target.append(historyWrap);
  document.getElementById('aiCostFx').value=data.settings.fx_toman;
  const rates=document.getElementById('aiCostRates');rates.replaceChildren();
  for(const rate of data.rates){const label=el('label',rate.label+' — دلار هر درخواست '),input=el('input',null,{type:'number',min:'0',max:'100',step:'any',value:rate.unit_usd??'',placeholder:'نامشخص'});input.dataset.task=rate.task;label.append(input);rates.append(label);}
 }
 async function load(extra={}){
  const token=++loadVersion,status=document.getElementById('aiCostStatus'),buttons=document.querySelectorAll('[data-ai-cost-action]');
  buttons.forEach(b=>b.disabled=true);status.textContent='در حال دریافت گزارش…';container().setAttribute('aria-busy','true');
  try{const data=await request({action:'report',...range(),...extra});if(token===loadVersion){render(data);status.textContent='گزارش به‌روز شد.';}return true;}
  catch(error){status.textContent=error.message;return false;}
  finally{if(token===loadVersion){buttons.forEach(b=>b.disabled=false);container().setAttribute('aria-busy','false');}}
 }
 function init(){
  if(!container())return;
  const now=new Date(),ymd=now.toISOString().slice(0,10);document.getElementById('aiCostFrom').value=ymd.slice(0,8)+'01';document.getElementById('aiCostUntil').value=ymd;
  document.getElementById('aiCostRefresh').addEventListener('click',()=>load());
  document.getElementById('aiCostSave').addEventListener('click',()=>{
   const input=document.getElementById('aiCostFx'),rateInputs=[...document.querySelectorAll('#aiCostRates input')];if(!input.reportValidity()||rateInputs.some(x=>!x.reportValidity()))return;
   load({action:'settings',fx_toman:Number(input.value),rates:rateInputs.map(x=>({task:x.dataset.task,unit_usd:x.value===''?null:Number(x.value)}))});
  });
  document.getElementById('aiCostTopup').addEventListener('click',async()=>{
   const input=document.getElementById('aiCostTopupAmount');if(!input.reportValidity())return;
   const amount=Number(input.value);if(!pendingTopup||pendingTopup.amount_usd!==amount)pendingTopup={action:'topup',amount_usd:amount,request_id:crypto.randomUUID()};
   if(await load(pendingTopup)){pendingTopup=null;input.value='';}
  });
  // Refresh only while this private section is visible; no polling while logged out.
  setInterval(()=>{if(report&&document.getElementById('dashboard')?.classList.contains('show')&&document.getElementById('viewBotSettings')?.classList.contains('active'))load();},60000);
 }
 root.RadinAiCosts={load};init();
})(globalThis);
