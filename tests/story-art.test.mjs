import {test} from 'node:test';import assert from 'node:assert/strict';
import {generateStoryArt,generateCreativeCover} from '../supabase/functions/radin-instagram-export/story-art.mjs';
import {buildStorySvg} from '../supabase/functions/radin-instagram-export/story-template.mjs';
const image='a'.repeat(1400);
test('OpenAI generates only background; article photo is separately preserved',async()=>{
 let sent,logged;
 const artData=await generateStoryArt({title:'خبر',summary:'متن خبر',variant:1,apiKey:'test',request:async(url,opts)=>{sent=JSON.parse(opts.body);assert.match(url,/images\/generations/);return new Response(JSON.stringify({data:[{b64_json:image}],usage:{input_tokens:10}}));},record:async e=>logged=e});
 assert.equal(sent.n,1);assert.equal(sent.output_format,'jpeg');assert.equal(sent.output_compression,95);assert.match(sent.prompt,/No people, faces/);assert.equal(sent.quality,'high');assert.equal(logged.status,'succeeded');
 const original='data:image/jpeg;base64,YWJj';const svg=buildStorySvg({imageData:original,artData,title:'خبر امروز',summary:'این خبر در نشست امروز بررسی شد.'});
 assert.ok(svg.includes('href="'+original+'"'));assert.equal((svg.match(/<image /g)||[]).length,2);assert.match(svg,/@RadinNews/);
});
test('missing credits and invalid artwork fail explicitly, with no fake background',async()=>{
 await assert.rejects(generateStoryArt({apiKey:'',title:'خبر'}),/کلید OpenAI/);
 await assert.rejects(generateStoryArt({apiKey:'test',title:'خبر',request:async()=>new Response('{}',{status:429})}),/اعتبار یا سهمیه/);
 assert.throws(()=>buildStorySvg({imageData:'data:image/jpeg;base64,YWJj',artData:'https://example.com',title:'خبر'}),/Invalid story background/);
});

test('creative cover asks OpenAI to design entire artwork and typography using the factual photo',async()=>{
 let body;
 const result=await generateCreativeCover({title:'عنوان دقیق خبر',summary:'این یک جمله کامل خبری است.',imageData:'data:image/jpeg;base64,YWJj',apiKey:'test',request:async(url,options)=>{
  assert.match(url,/images\/edits$/);body=JSON.parse(options.body);return new Response(JSON.stringify({data:[{b64_json:image}]}));
 }});
 assert.equal(body.images[0].image_url,'data:image/jpeg;base64,YWJj');assert.match(body.prompt,/ENTIRE finished/);assert.match(body.prompt,/عنوان دقیق خبر/);assert.match(body.prompt,/این یک جمله کامل خبری است/);assert.ok(result.startsWith('data:image/jpeg;base64,'));
});
