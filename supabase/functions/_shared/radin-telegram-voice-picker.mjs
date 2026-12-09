import {confirmNarrationQuote,makeNarrationQuote} from "./radin-narration-consent.mjs";
import {narrationDisplayChoices,narrationPublicQuote,playApprovedVoiceSample,resolveNarrationDisplayChoice} from "./radin-narration-display.mjs";

const ns="rn1";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const numeric=/^[1-9][0-9]{0,15}$/;
const slot=/^(?:[1-9]|1\d|20)$/;
const bytes=new TextEncoder();
const fa=new Intl.NumberFormat("fa-IR");
const button=(text,...data)=>{
  const callback_data=[ns,...data].join(":");
  if(bytes.encode(callback_data).length>64)throw Error("narration_callback_too_long");
  return {text,callback_data};
};
const approvedChoices=registry=>{
  const choices=narrationDisplayChoices(registry);
  // No apparent choice unless there are at least two independently playable voices.
  const picks=choices.map(({serviceSlot,voiceSlot})=>resolveNarrationDisplayChoice(registry,{serviceSlot,voiceSlot}));
  if(new Set(picks.map(p=>p.previewId)).size!==picks.length ||
     new Set(picks.map(p=>p.provider+"|"+p.voice)).size!==picks.length)return [];
  return picks.length>=2&&picks.length<=8?choices:[];
};
export function voicePickerButton(jobId,{registry,enabled}={}){
  return enabled===true&&typeof jobId==="string"&&UUID.test(jobId)&&approvedChoices(registry).length
    ?button("🎙 انتخاب گوینده و شنیدن نمونه", "open",jobId):null;
}
function current(p,actor,jobId){
  return p?.actor===actor&&p?.jobId===jobId&&p?.chatType==="private"&&p?.state==="review"&&
    p?.publicationState==="idle"&&Number.isSafeInteger(p?.sourceRevision)&&p.sourceRevision>=0&&
    Number.isSafeInteger(p?.styleRevision)&&p.styleRevision>=0&&p.renderedStyleRevision===p.styleRevision;
}
// Call from the existing webhook after its signature check and current role check.
// The only state transition from a user click is queueing the specifically confirmed quote.
export async function voicePickerCallback(update,ctx){
  const q=update?.callback_query;
  const raw=q?.data;
  if(typeof raw!=="string"||!raw.startsWith(ns+":"))return false;
  const chat=q?.message?.chat,actor=String(q?.from?.id??"");
  if(chat?.type!=="private"||!numeric.test(actor)||String(chat.id)!==actor||
     ctx?.authorized!==true||typeof ctx?.send!=="function")return true;
  const send=(text,rows)=>ctx.send({chatId:actor,text,...(rows?{replyMarkup:{inline_keyboard:rows}}:{})});
  const rawParts=raw.split(":");
  const [,action,id,p,v]=rawParts;
  if(bytes.encode(raw).length>64||!UUID.test(id??""))return true;
  const isVote=action==="listen"||action==="pick";
  if(!(isVote?rawParts.length===5&&slot.test(p??"")&&slot.test(v??""):
      rawParts.length===3&&["open","confirm"].includes(action)))return true;
  const registry=ctx.registry;
  const catalog=ctx.enabled===true?approvedChoices(registry):[];
  if(!catalog.length){
    await send("انتخاب گوینده هنوز آماده نیست. هیچ نریشنی ساخته نشد و هزینه‌ای ثبت نشد.");
    return true;
  }
  try{
    if(action==="confirm"){
      const offered=await ctx.openQuote({id,actor});
      if(!offered||!catalog.some(c=>{
        const pick=resolveNarrationDisplayChoice(registry,c);
        return pick.provider===offered.provider&&pick.voice===offered.voice;
      }))throw Error("narration_voice_unavailable");
      const confirmed=await confirmNarrationQuote({actor,quoteId:id,confirmed:true,
        openQuote:async()=>offered,readPreview:ctx.readPreview,claim:ctx.claim,registry,now:ctx.now?.()});
      await send("درخواست دوبله تأیید شد. سقف هزینه "+fa.format(confirmed.maxToman)+
        " تومان است. خروجی فقط در همین چت تحویل می‌شود.");
      return true;
    }
    const preview=await ctx.readPreview({actor,jobId:id});
    if(!current(preview,actor,id))throw Error("narration_preview_not_current");
    if(action==="open"){
      const rows=catalog.map(c=>[
        button("شنیدن نمونهٔ "+fa.format(c.voiceSlot), "listen",id,c.serviceSlot,c.voiceSlot),
        button("انتخاب صدای "+fa.format(c.voiceSlot), "pick",id,c.serviceSlot,c.voiceSlot)
      ]);
      await send("نمونه‌های کوتاه را رایگان گوش کنید. انتخاب صدا پولی نیست. ساخت دوبله بعد از تأیید جداگانهٔ هزینه آغاز می‌شود.",rows);
    }else{
      const slots={serviceSlot:Number(p),voiceSlot:Number(v)};
      if(!catalog.some(c=>c.serviceSlot===slots.serviceSlot&&c.voiceSlot===slots.voiceSlot))
        throw Error("narration_voice_unavailable");
      if(action==="listen"){
        await playApprovedVoiceSample(registry,slots,{actor,readApprovedSample:ctx.readApprovedSample,sendPrivate:ctx.sendAudio});
      }else{
        const chosen=resolveNarrationDisplayChoice(registry,slots);
        const quote=await makeNarrationQuote({actor,preview,provider:chosen.provider,voice:chosen.voice,
          registry,persist:ctx.persist,now:ctx.now?.()});
        await send(narrationPublicQuote(registry,slots,quote),[
          [button("تأیید هزینه و ساخت دوبله","confirm",quote.id)],
          [button("بازگشت به انتخاب گوینده","open",id)]
        ]);
      }
    }
  }catch(e){
    const reason=String(e?.message??"");
    const messages={
      narration_preview_changed_requote:"ویدیو یا تنظیمات زیرنویس بعد از نمایش قیمت تغییر کرده. از پیش‌نمایش فعلی دوباره صدا را انتخاب کنید.",
      narration_preview_not_current:"پیش‌نمایش ویدیو تغییر کرده یا معتبر نیست. دوباره از پیش‌نمایش فعلی وارد شوید.",
      narration_sample_unavailable:"نمونهٔ ذخیره‌شده فعلاً در دسترس نیست. هیچ هزینه‌ای ثبت نشد.",
      narration_price_changed_requote:"تعرفه تغییر کرده. صدا را دوباره انتخاب کنید تا مبلغ جدید نمایش داده شود.",
      narration_already_confirmed_or_changed:"این تأیید قبلاً ثبت شده یا دیگر معتبر نیست. درخواست دیگری شروع نشد.",
      narration_unconfirmed_or_expired:"این پیشنهاد منقضی شده. صدا را دوباره انتخاب کنید."
    };
    await send(Object.hasOwn(messages,reason)?messages[reason]:"این مرحله کامل نشد. اگر تأیید را زده‌اید، وضعیت همان درخواست را بررسی کنید.");
  }
  return true;
}
