export function aiCostRange(period='charge',now=new Date()){
 const until=new Date(now.getTime()+1000).toISOString();
 if(period==='charge')return {p_from:null,p_until:until};
 const from=period==='today'?new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())):new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
 return {p_from:from.toISOString(),p_until:until};
}
export function formatAiCostReport(report){
 const fa=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(Number(n)||0);
 const usd=n=>Number(n||0).toFixed(4);
 const lines=['💳 هزینهٔ کارهای AI — برآورد، نه صورتحساب','بازه UTC: '+report.from.slice(0,10)+' تا '+report.until.slice(0,10),'نرخ فعلی دلار: '+fa(report.settings.fx_toman)+' تومان','مجموع: $'+usd(report.total_usd)+' | '+fa(report.total_toman)+' تومان | '+fa(report.total_rial)+' ریال',''];
 for(const row of report.rows||[]){
  lines.push(row.label+' — '+fa(row.requests)+' درخواست'+(row.failed?'؛ '+fa(row.failed)+' ناموفق':''),'کل: $'+usd(row.usd)+' | '+fa(row.toman)+' تومان | '+fa(row.rial)+' ریال',row.unit_usd==null?'هر درخواست: نامشخص':'میانگین هر درخواست قیمت‌گذاری‌شده: $'+usd(row.unit_usd)+' | '+fa(row.unit_toman)+' تومان',...(row.unpriced?['⚠️ '+fa(row.unpriced)+' مورد با هزینهٔ نامشخص']:[]),'');
 }
 const credit=report.credit;
 lines.push('شروع حافظهٔ شارژ: '+(credit.since?new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(credit.since)):'—'),'شارژ اعلام‌شده: $'+usd(credit.reported_topups_usd)+' | '+fa(credit.reported_topups_toman)+' تومان','مصرف از شارژ: $'+usd(credit.estimated_spend_usd)+' | '+fa(credit.estimated_spend_toman)+' تومان','ماندهٔ محاسباتی پس از شارژ: $'+usd(credit.estimated_remaining_usd)+' | '+fa(credit.estimated_remaining_toman)+' تومان | '+fa(credit.estimated_remaining_rial)+' ریال',credit.unpriced_events?'⚠️ هزینه‌های نامشخص در مانده کسر نشده‌اند.':'','این موجودی رسمی OpenAI نیست. نرخ‌های مرجع تخمینی‌اند؛ هزینهٔ ثبت‌شدهٔ usage، در صورت وجود، جایگزین نرخ مرجع می‌شود. نرخ جدید فقط برای کارهای بعدی است.');
 return lines.filter(x=>x!==undefined).join('\n');
}
