export function formatActorAiCosts(report,actor){
 if(!report||String(report.actor_id)!==String(actor)||!Array.isArray(report.rows))throw Error('actor_cost_unavailable');
 const fa=n=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(n),usd=n=>'$'+Number(n).toFixed(6);
 const lines=['🧾 ریز هزینهٔ AI حساب خودتان — امروز ایران'];
 for(const row of report.rows){for(const k of ['requests','unpriced','usd','toman','rial'])if(!Number.isFinite(Number(row[k]))||Number(row[k])<0)throw Error('actor_cost_invalid');lines.push(row.label+' — '+fa(row.requests)+' درخواست'+(row.failed?'؛ '+fa(row.failed)+' ناموفق':''),'کل: '+fa(row.toman)+' تومان',row.priced>0?'میانگین قیمت‌گذاری‌شده: '+fa(row.toman/row.priced)+' تومان':'میانگین: —',...(row.unpriced?['⚠️ '+fa(row.unpriced)+' هزینهٔ نامشخص؛ صفر فرض نشده است.']:[]));}
 lines.push('جمع هزینهٔ ثبت‌شدهٔ خودتان: '+fa(report.toman)+' تومان','نرخ هر رویداد از حافظهٔ هزینه خوانده شده است؛ این اعداد برآورد سامانه‌اند.');return lines.join('\n');
}
