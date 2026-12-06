export function nativeStoryPackageMenu(itemId) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(itemId??"")) throw Error("story_package_invalid_item");
  return {
    text:"بستهٔ اینستاگرام\nاستوری ۹:۱۶ از متن تأییدشدهٔ همین مطلب ساخته می‌شود؛ بدون خواندن پولی دوباره و بدون انتشار خودکار.",
    reply_markup:{inline_keyboard:[[{text:"🖼 ساخت استوری ۹:۱۶",callback_data:"insta:export:"+itemId+":s"}]]},
  };
}
export async function handleNativeStoryPackageClick({
  callback, db, answerCallback, telegram, callStoryPackage, waitUntil,
}) {
  const match=String(callback?.data??"").match(/^insta:export:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):s$/iu);
  if (!match) return false;
  const itemId=match[1], actor=callback?.from?.id, chat=callback?.message?.chat;
  if (!Number.isSafeInteger(actor)||actor<1||chat?.type!=="private"||chat.id!==actor||!/^[A-Za-z0-9_-]{1,128}$/u.test(String(callback?.id??""))) {
    await answerCallback(String(callback?.id??""),"استوری فقط در گفت‌وگوی خصوصی خودتان آماده می‌شود.");
    return true;
  }
  const bytes=new TextEncoder().encode("instagram-story/"+actor+"/"+callback.id+"/"+itemId);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join("-");
  const claim=await db.from("bot_activity").insert({id,event_type:"instagram_story_package_requested",item_id:itemId,actor:"telegram:"+actor,details:{destination:"private_story_document"}});
  if (claim.error) {
    await answerCallback(String(callback.id),claim.error.code==="23505"?"این کلیک قبلاً پردازش شده.":"درخواست استوری ثبت نشد.");
    return true;
  }
  await answerCallback(String(callback.id),"در حال بررسی متن و ساخت استوری بستهٔ اینستاگرام…");
  const task=(async()=>{
    let result;
    try{result=await callStoryPackage({action:"story_package",actor,id:itemId});}
    catch {result={error:"story_package_delivery_uncertain"};}
    const missing=["story_package_not_ready","source_changed"].includes(result?.error);
    const reflow=["story_reflow_required","poster_source_design_requires_rebuild","poster_slide_unreadable"].includes(result?.error);
    const storyMessage=result?.ok?"استوری در فایل بالا آمادهٔ دانلود است.":missing?
      "برای ساخت استوری این مطلب، اول یک خروجی بازتولیدشدهٔ تأییدشده برای همین نسخه از محتوا لازم است.":reflow?
      "این متن و داده در قالب خوانای استوری جا نشد. استوری ناقص ارسال نشد و محتوای خبر نیاز به بازبینی دارد.":
      "ارسال استوری تأیید نشد. قبل از تلاش دوباره، پیام‌های همین گفت‌وگو را بررسی کنید.";
    await telegram("sendMessage",{chat_id:chat.id,text:storyMessage,disable_web_page_preview:true});
  })();
  if (typeof waitUntil==="function") waitUntil(task);
  else await task;
  return true;
}
