import {withTomanDisplay,readTomanRate} from './toman-display.mjs';
export function budgetPolicyText(status){
 const p=status.policy, money=n=>'$'+Number(n||0).toFixed(4);
 const lines=['💰 بودجه و محدودیت‌های AI','سقف کل روزانه: '+money(p.daily_usd)+' — مصرف/رزرو: '+money(status.daily_spent),'سقف کل ماهانه: '+money(p.monthly_usd)+' — مصرف/رزرو: '+money(status.monthly_spent),'سقف پیش‌فرض روزانه هر دستیار: '+money(p.assistant_daily_usd),'تلاش مجدد: '+p.max_retries+' بار (علاوه بر تلاش اولیه)','توقف تولید پیش از رسیدن مانده به: '+money(p.minimum_balance_usd),'هشدار: مصرف '+p.warning_percent+'٪ بودجه','ماندهٔ تخمینی پس از رزروها: '+money(status.remaining_usd),'روز و ماه بر اساس وقت ایران محاسبه می‌شوند. سهم دستیار داخل سقف کل است.'];
 if(status.poster_quota){lines.push('سقف روزانهٔ پوستر خلاقانهٔ هر دستیار: '+status.poster_quota.daily_limit+' تصویر پولی');for(const a of status.poster_quota.assistants||[])lines.push('پوستر دستیار '+a.id+': '+a.used+' تولید/رزرو از '+status.poster_quota.daily_limit+' امروز');}
 for(const a of status.assistants||[])lines.push('دستیار '+a.id+': '+money(a.spent)+' از '+money(a.daily_usd)+' روزانه');
 lines.push('مبالغ برآورد سامانه‌اند؛ رزرو قبل از تماس AI انجام می‌شود و پس از ثبت نتیجه تسویه می‌شود.');return lines.join('\n');
}
export async function handleBudgetControls({db,telegram,answerCallback,update,ownerIds}){
 const cb=update.callback_query,msg=update.message??update.edited_message,chat=cb?.message?.chat??msg?.chat,actor=String(cb?.from?.id??msg?.from?.id??'');
 const text=String(msg?.text||'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/٫/g,'.').replace(/^💰 بودجه \/budget$/,'/budget');
 const data=String(cb?.data||'');if(!data.startsWith('botbudget:')&&!/^\/budget(?:@[A-Za-z0-9_]+)?(?:\s|$)/.test(text))return false;
 const privateOwner=ownerIds.includes(actor)&&chat?.type==='private'&&String(chat.id)===actor;
 if(!privateOwner){if(cb)await answerCallback(String(cb.id),'تنظیم بودجه فقط در اختیار مدیر اصلی و در گفت‌وگوی خصوصی است.');else if(chat)await telegram('sendMessage',{chat_id:chat.id,text:'تنظیم بودجه فقط در اختیار مدیر اصلی است.'});return true;}
 telegram=withTomanDisplay(db,telegram);
 if(cb)await answerCallback(String(cb.id));
 const send=body=>telegram('sendMessage',{chat_id:chat.id,...body});
 let key,value,assistant;
 const command=text.split(/\s+/);const parts=data.split(':');
 const tomanCommand=command[1]==='set_toman'||command[1]==='assistant_toman';
 if(command[1]==='set_toman')command[1]='set';if(command[1]==='assistant_toman')command[1]='assistant';
 if(command[1]==='set'&&command.length===4){key=command[2];value=Number(command[3]);}
 else if(command[1]==='assistant'&&command.length===4){key='assistant';assistant=command[2];value=Number(command[3]);}
 else if(parts[1]==='set'&&parts.length===4){key=parts[2];value=Number(parts[3]);}
 else if(parts[1]==='allocate'&&parts.length===4){key='assistant';assistant=parts[2];value=Number(parts[3]);}
 if(key){
  if(tomanCommand){if(!['daily','monthly','assistant','minimum'].includes(key)){await send({text:'این کلید مبلغ تومانی نیست.'});return true;}const rate=await readTomanRate(db);if(!rate){await send({text:'نرخ تبدیل در دسترس نیست؛ بودجه تغییر نکرد.'});return true;}value=value/rate;}
  if(!['daily','monthly','assistant','posters','retries','minimum','warning'].includes(key)||!Number.isFinite(value)||value<0||assistant&&!/^[1-9][0-9]{0,15}$/.test(assistant)) {await send({text:'مقدار یا شناسه معتبر نیست.'});return true;}
  if(key==='posters'){if(!Number.isInteger(value)||value>500){await send({text:'سقف پوستر باید عدد صحیح از ۰ تا ۵۰۰ باشد.'});return true;}const {data:ok,error}=await db.rpc('set_assistant_poster_quota',{p_limit:value,p_actor:'telegram:'+actor});if(error||ok!==true){await send({text:'سقف تعداد پوستر ذخیره نشد.'});return true;}}else{
  const {error}=await db.rpc('update_ai_budget_policy',{p_key:key,p_value:value,p_actor:'telegram:'+actor,p_assistant:assistant?Number(assistant):null});
  if(error){await send({text:'تنظیم بودجه ذخیره نشد؛ مقدار را بررسی کنید. تخصیص فقط برای دستیار فعال ممکن است.'});return true;}
 }
 }
 const {data:status,error}=await db.rpc('ai_budget_status');
 if(error||!status){await send({text:'خواندن تنظیمات بودجه انجام نشد.'});return true;}
 const {data:quota,error:quotaError}=await db.rpc('assistant_poster_quota_status');if(!quotaError&&quota)status.poster_quota=quota;
 const keyboard=[];
 const options={posters:[10,20,30,50],daily:[.5,1,2,5,10],monthly:[10,20,30,50,100],assistant:[.5,1,2,5],retries:[0,1,2,3],minimum:[0,.5,1,2,5],warning:[25,50,75,90]};
 if(parts[1]==='edit'&&options[parts[2]]){
  const field=parts[2];for(const v of options[field])keyboard.push([{text:String(v)+(field==='posters'?' پوستر':field==='retries'?' بار':field==='warning'?'٪':' دلار'),callback_data:'botbudget:set:'+field+':'+v}]);
 }else if(parts[1]==='assistants'){
  for(const a of status.assistants||[])keyboard.push([{text:'سهمیه دستیار '+a.id,callback_data:'botbudget:person:'+a.id}]);
 }else if(parts[1]==='person'&&/^[1-9][0-9]{0,15}$/.test(parts[2]||'')){
  for(const v of [.5,1,2,5])keyboard.push([{text:'روزانه '+v+' دلار',callback_data:'botbudget:allocate:'+parts[2]+':'+v}]);
 }else{
  for(const [field,label] of [['posters','تعداد پوستر خلاقانهٔ دستیار'],['daily','سقف کل روزانه'],['monthly','سقف کل ماهانه'],['assistant','پیش‌فرض دستیار'],['retries','تلاش مجدد'],['minimum','حداقل مانده'],['warning','درصد هشدار']])keyboard.push([{text:'✏️ '+label,callback_data:'botbudget:edit:'+field}]);
  keyboard.push([{text:'👥 تخصیص اختصاصی دستیار',callback_data:'botbudget:assistants'}]);
 }
 keyboard.push([{text:'🔄 بودجه و محدودیت‌ها',callback_data:'botbudget:show'}]);
 await send({text:budgetPolicyText(status)+'\n\nمبلغ دلخواه به تومان با دستور:\n/budget set_toman daily 454500\n/budget set_toman monthly 9090000\n/budget assistant_toman ID 606000\nدستورهای قدیمی set و assistant همچنان ورودی دلاری دارند\n/budget set posters 30\nکلیدها: daily / monthly / assistant / posters / retries / minimum / warning',reply_markup:{inline_keyboard:keyboard}});return true;
}
export async function deliverBudgetAlerts(db,telegram,ownerIds){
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
