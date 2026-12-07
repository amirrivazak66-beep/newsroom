import test from "node:test";
import assert from "node:assert/strict";
import {wireInstagramRepeat} from "../supabase/functions/radin-telegram-webhook/wire-instagram-repeat.mjs";
async function smokeRepeat(worker,assert){
 const i=worker.indexOf("async function handleInstagramBot("), j=worker.indexOf("\n}\n",i+1);
 const id="00000000-0000-4000-8000-000000000001", chat={id:5,type:"private"}, sent=[], rpc=[], fresh=[];
 let reply={status:"cancelled"};
 const handler=new Function("URL","withTomanDisplay","handleSubtitleSettings","handleVideoPersian","instagramUrl","cleanInstagramCaption","offerInstagramMode",worker.slice(i,j+2)+"\nreturn handleInstagramBot;")(URL,(_,x)=>x,async()=>false,async()=>false,()=>({shortcode:"ABCDE",url:"https://www.instagram.com/p/ABCDE/"}),s=>s,async(_,__,item)=>fresh.push(item));
 const run=update=>handler({update,staffIds:["5"],ownerIds:["5"],providerKey:"mock",botToken:"7:mock",waitUntil:()=>{throw Error("unexpected import")},answerCallback:async()=>{},telegram:async (type,data)=>sent.push([type,data]),
  db:{rpc:async (name,args)=>{rpc.push([name,args]);return {data:name==="enqueue_instagram_import"?{existing:true,id,state:"complete"}:reply}}}});
 await run({message:{chat,from:{id:5},text:"https://www.instagram.com/p/ABCDE/"}});assert(sent[0][1].reply_markup.inline_keyboard[0].map(x=>x.text).join(",")==="بله,خیر");assert(fresh.length===0);
 function click(choice){return run({callback_query:{id:"click",data:"ig:again:"+choice+":"+id,from:{id:5},message:{chat,message_id:7,from:{id:7,is_bot:true}}}});}
 await click("no");assert(rpc[1][1].p_choice==="no"&&fresh.length===0);
 reply={status:"already_decided"};await click("yes");assert(fresh.length===0);
 reply={status:"draft",item_id:"new"};await click("yes");assert(fresh.length===1&&fresh[0]==="new");
}
const base=async function handleInstagramBot({db,telegram,answerCallback,update,staffIds,ownerIds,botToken,providerKey,waitUntil,offerPosterChoice,deliverPreview}){
 const cb=update.callback_query,m=update.message,actor=String(cb?.from?.id??m?.from?.id),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),command='';
 const send=(text,extra={})=>telegram('sendMessage',{chat_id:chat.id,text,...extra});
 if(command==='/support_errors'||data==='ig:errors'){return true;}
 const {data:job}=await db.rpc('enqueue_instagram_import',{});
  await send('لینک ثبت شد. تا دریافت کامل رسانه‌ها و انتخاب شما');
};
test("a repeated link asks first, No stops, and Yes opens a fresh draft",()=>smokeRepeat(wireInstagramRepeat(base.toString()+"\n\n"),assert.ok));
