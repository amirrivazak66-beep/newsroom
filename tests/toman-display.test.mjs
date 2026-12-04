import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayTomanText,withTomanDisplay} from '../supabase/functions/_shared/toman-display.mjs';
import {formatActorAiCosts} from '../supabase/functions/_shared/actor-ai-costs.mjs';
const db=rate=>({from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{fx_toman:rate}})})})})});
test('current quotes use stored rate, missing rate is explicit, never zero or default',()=>{
 assert.equal(displayTomanText('سقف $0.05',303000),'سقف ۱۵٬۱۵۰ تومان');
 assert.match(displayTomanText('سقف $0.05',null),/نامشخص/);
 assert.match(displayTomanText('باقی‌مانده $-0.01',303000),/۳٬۰۳۰ تومان/);
 assert.equal(displayTomanText('روزانه 2 دلار',400000),'روزانه ۸۰۰٬۰۰۰ تومان');
});
test('only UI text and labels change, confirmation amount and callback are untouched',async()=>{
 let result;const send=withTomanDisplay(db(303000),async(_,body)=>{result=body;});
 const body={text:'تنظیمات زیرنویس',reply_markup:{inline_keyboard:[[{text:'شروع با سقف $0.03',callback_data:'ig:fa:confirm:id'}]]}};
 await send('sendMessage',body);assert.match(result.reply_markup.inline_keyboard[0][0].text,/۹٬۰۹۰ تومان/);assert.equal(result.reply_markup.inline_keyboard[0][0].callback_data,'ig:fa:confirm:id');assert.match(body.reply_markup.inline_keyboard[0][0].text,/\$/);
 await send('sendMessage',{text:'خبر بودجه دولت $100'});assert.equal(result.text,'خبر بودجه دولت $100');
 await send('sendPhoto',{caption:'خبر اقتصادی $100',photo:'https://example.com/image.jpg'});assert.equal(result.caption,'خبر اقتصادی $100');
});
test('historical own costs use stored toman values without current-rate conversion',()=>{
 const s=formatActorAiCosts({actor_id:1,usd:1,toman:200000,rial:2000000,rows:[{label:'کار',requests:1,priced:1,unpriced:0,usd:1,toman:200000,rial:2000000}]},1);
 assert.match(s,/۲۰۰٬۰۰۰ تومان/);assert.ok(!s.includes('$'));assert.ok(!s.includes('۳۰۳٬۰۰۰'));
});
import {handleBudgetControls} from '../supabase/functions/_shared/budget-controls.mjs';
test('new toman input converts once, old USD callbacks retain exact amounts, missing rate blocks mutation',async()=>{
 for(const [text,rate,expected] of [['/budget set_toman daily 606000',303000,2],['/budget assistant_toman 123 606000',303000,2],['/budget set daily 2',303000,2],['/budget set_toman daily 606000',null,null]]){
  const calls=[];const status={policy:{},assistants:[]};const client={...db(rate),rpc:async(name,args)=>{calls.push({name,args});return {data:name==='ai_budget_status'?status:null}}};
  await handleBudgetControls({db:client,telegram:async()=>{},answerCallback:async()=>{},ownerIds:['1'],update:{message:{from:{id:1},chat:{id:1,type:'private'},text}}});
  const mutation=calls.find(c=>c.name==='update_ai_budget_policy');if(expected===null)assert.equal(mutation,undefined);else assert.equal(mutation.args.p_value,expected);
 }
});
