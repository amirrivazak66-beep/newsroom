import {test} from 'node:test';import assert from 'node:assert/strict';
import {summarizeStory,validateStorySummary} from '../supabase/functions/radin-instagram-export/story-summary.mjs';
const summary='روسیه و سودان جنوبی درباره بحران غذا رایزنی کردند.';
function response(text,finishReason='STOP'){return new Response(JSON.stringify({candidates:[{finishReason,content:{parts:[{text:JSON.stringify({summary:text})}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:20}}));}
test('Gemini receives source and produces intact summary with usage logging',async()=>{
 let recorded,call;
 const result=await summarizeStory({title:'رایزنی',body:'متن منبع خبر',apiKey:'test',request:async(url,options)=>{call=JSON.parse(options.body);assert.match(url,/gemini-3.1-flash-lite/);return response(summary)},record:async value=>recorded=value});
 assert.equal(result,summary);assert.match(call.contents[0].parts[0].text,/متن منبع خبر/);assert.equal(recorded.status,'succeeded');
});
test('retries incomplete and oversized output, accepts complete second sentence',async()=>{
 let count=0;
 assert.equal(await summarizeStory({title:'خبر',body:'متن',apiKey:'test',request:async()=>++count===1?response('این جمله ناتمام است…'):response(summary)}),summary);
 assert.equal(count,2);
});
test('no missing key, cut-off generation or oversized summary silently reaches image',async()=>{
 assert.equal(validateStorySummary('متن ناتمام درباره.'),false);
 assert.equal(validateStorySummary('متن خبر '.repeat(20)+'.'),false);
 await assert.rejects(summarizeStory({title:'خبر',apiKey:''}),/کلید Gemini/);
 await assert.rejects(summarizeStory({title:'خبر',apiKey:'test',request:async()=>response(summary,'MAX_TOKENS')}),/ناقص ذخیره نشد/);
 await assert.rejects(summarizeStory({title:'خبر',apiKey:'test',request:async()=>new Response('{}',{status:429})}),/سهمیه/);
});
test('temporary Gemini overload retries and then uses a second Gemini model',async()=>{
 const models=[];
 const result=await summarizeStory({title:'خبر',body:'متن خبر',apiKey:'test',request:async url=>{
   models.push(url);
   return models.length<3?new Response(JSON.stringify({error:{status:'UNAVAILABLE',message:'busy'}}),{status:503}):response(summary);
 }});
 assert.equal(result,summary);assert.match(models[2],/gemini-3.8-flash:generateContent/);
});
