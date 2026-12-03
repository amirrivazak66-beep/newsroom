// Keep command texts stable: existing reply-keyboard handlers depend on them.
// Custom emoji icons stay off unless explicitly enabled after Telegram eligibility is checked.
export function buildNewsroomMenu(isAdmin,trialActive=false,{customEmojiEnabled=false,icons={}}={}){
 const button=(key,text,style)=>{
  const result={text,...(style?{style}:{})};
  const id=String(icons[key]||'');
  if(customEmojiEnabled===true && /^[0-9]{16,24}$/.test(id))result.icon_custom_emoji_id=id;
  return result;
 };
 const keyboard=[[
  isAdmin||trialActive?button('submit','📨 ثبت خبر','primary'):button('register','🔐 ثبت‌نام و شروع آزمایشی','primary')
 ]];
 if(isAdmin){
  keyboard.push(
   [button('queue','🗓️ صف انتشار','success')],
   [button('history','📚 تاریخچه خبرها'),button('ai','💳 هزینه کارهای AI','primary')],
   [button('settings','⚙️ تنظیمات ربات'),button('account','👤 حساب کاربری')],
   [button('subtitles','🎨 تنظیمات زیرنویس')],
  );
 }else keyboard.push([button('account','👤 حساب کاربری')]);
 keyboard.push([button('help','ℹ️ راهنما و قوانین'),button('support','💬 پشتیبانی','primary')]);
 return {keyboard,resize_keyboard:true,is_persistent:true,input_field_placeholder:isAdmin||trialActive?'خبر، لینک یا محتوای فورواردی را اینجا بفرستید':'برای شروع، ثبت‌نام یا حساب کاربری را انتخاب کنید'};
}
