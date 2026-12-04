import {subtitleStyle,SUBTITLE_PRESETS} from './subtitle-style.mjs';
// Visible, explicit choices: opening a category never changes the saved value.
export const SUBTITLE_CHOICES=Object.freeze({
 q:{key:'theme',title:'انتخاب قالب اختصاصی زیرنویس',values:[['plain','سادهٔ قبلی'],['gold','✨ طلایی'],['red','🔴 خبری قرمز'],['blue','🔵 شیشه‌ای آبی'],['light','⚪ مینیمال روشن']]},
 a:{key:'motion',title:'حرکت زیرنویس',values:[['none','ثابت'],['fade','ورود و خروج نرم']]},
 c:{key:'color',title:'رنگ متن',values:[['#FFFFFF','⚪ سفید'],['#FFE600','🟡 زرد'],['#00FFFF','🔵 فیروزه‌ای'],['#000000','⚫ سیاه']]},
 b:{key:'background',title:'رنگ زمینه',values:[['#000000','⚫ سیاه'],['#101C35','🔵 سرمه‌ای'],['#FFFFFF','⚪ سفید']]},
 o:{key:'opacity',title:'شدت زمینه',values:[[0,'بدون زمینه — ۰٪'],[35,'کم‌رنگ — ۳۵٪'],[65,'معمولی — ۶۵٪'],[85,'پررنگ — ۸۵٪']]},
 z:{key:'size',title:'اندازهٔ نوشته',values:[[24,'کوچک — ۲۴'],[32,'متوسط — ۳۲'],[40,'بزرگ — ۴۰'],[56,'خیلی درشت — ۵۶'],[64,'ویژه — ۶۴']]},
 f:{key:'font',title:'فونت',values:[['regular','وزیرمتن معمولی'],['bold','وزیرمتن ضخیم']]},
 p:{key:'position',title:'جای زیرنویس',values:[['bottom','پایین تصویر'],['middle','وسط تصویر']]}
});
export function subtitleChoiceLabel(category,style){const c=SUBTITLE_CHOICES[category];if(!c)throw Error('subtitle_choice_invalid');const s=subtitleStyle(style),v=s[c.key]??(category==='q'?'plain':'none'),found=c.values.find(([value])=>value===v);return found?found[1]:(category==='c'||category==='b'?'دلخواه '+String(v).toUpperCase():String(v));}
export function subtitleChoiceValue(category,index){const c=SUBTITLE_CHOICES[category];if(!c||!/^\d{1,2}$/.test(String(index))||!c.values[Number(index)])throw Error('subtitle_choice_invalid');const value=c.values[Number(index)][0];return {key:c.key,value,...(category==='q'?{patch:SUBTITLE_PRESETS[value]}:{})};}
export function subtitleChoicesMenu(category,style,scope,revision){
 const c=SUBTITLE_CHOICES[category],s=subtitleStyle(style);if(!c)throw Error('subtitle_choice_invalid');
 const rows=c.values.map(([value,label],i)=>[{text:(value===(s[c.key]??(category==='q'?'plain':'none'))?'✓ ':'')+label+((category==='c'||category==='b')?' '+value:''),callback_data:'ig:ss:set:'+scope+':'+revision+':'+category+':'+i}]);
 if(category==='c'||category==='b')rows.push([{text:'✏️ واردکردن رنگ دلخواه',callback_data:'ig:ss:'+(category==='c'?'hex':'bg')+':'+scope+':'+revision}]);
 rows.push([{text:'↩️ همهٔ تنظیمات زیرنویس',callback_data:'ig:ss:open:'+scope}]);
 const help=category==='q'?'انتخاب قالب، رنگ‌ها، اندازه، زمینه و حرکت را با هم تنظیم می‌کند؛ سپس می‌توانید آن‌ها را جدا تغییر دهید. پیش‌نمایش ویدیو قبل از تأیید لازم است.':category==='a'?'حرکت فقط روی نمایش زیرنویس اعمال می‌شود؛ صدای اصلی و متن ترجمه عوض نمی‌شوند.':category==='f'?'فونت انتخابی روی خروجی ویدیو اعمال می‌شود؛ نوشتهٔ دکمه‌ها از فونت خود تلگرام استفاده می‌کند.':category==='z'?'اندازه‌ها روی خروجی اعمال می‌شوند؛ در صورت طولانی‌بودن متن، اندازه برای جاگرفتن در دو خط کاهش می‌یابد.':category==='o'?'۰٪ زمینه را خاموش می‌کند؛ مقدار بالاتر، زمینه را پررنگ‌تر می‌کند.':'یک گزینه را انتخاب کنید؛ بازکردن این فهرست چیزی را تغییر نمی‌دهد.';
 return {text:'🎨 انتخاب '+c.title+'\nانتخاب فعلی: '+subtitleChoiceLabel(category,s)+'\n\n'+help,reply_markup:{inline_keyboard:rows}};
}
export function subtitleSettingsSummary(style){return Object.keys(SUBTITLE_CHOICES).map(k=>SUBTITLE_CHOICES[k].title+': '+subtitleChoiceLabel(k,style)).join('\n');}
