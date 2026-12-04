// Presentation only: never rewrite callback_data, provider amounts, or editorial media captions.
export async function readTomanRate(db){
 try{const r=await db.from('ai_cost_settings').select('fx_toman').eq('id',true).maybeSingle();const n=Number(r.data?.fx_toman);return !r.error&&Number.isFinite(n)&&n>0?n:null;}catch{return null;}
}
export function displayTomanText(text,rate){
 const value=String(text);const format=n=>Number.isFinite(rate)&&rate>0?new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(Math.sign(Number(n))*Math.ceil(Math.abs(Number(n))*rate))+' تومان':'مبلغ تومانی نامشخص (نرخ در دسترس نیست)';
 return value.replace(/\$(-?[0-9]+(?:\.[0-9]+)?)(?![0-9.])/g,(_,n)=>format(n)).replace(/\b([0-9]+(?:\.[0-9]+)?) دلار/g,(_,n)=>format(n));
}
export function withTomanDisplay(db,telegram){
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
