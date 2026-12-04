import {test} from 'node:test';import assert from 'node:assert/strict';
import {SUBTITLE_CHOICES,subtitleChoiceValue,subtitleChoicesMenu,subtitleSettingsSummary} from '../supabase/functions/_shared/subtitle-settings-ui.mjs';
import {SUBTITLE_STYLE_DEFAULT} from '../supabase/functions/_shared/subtitle-style.mjs';
import {handleSubtitleSettings} from '../supabase/functions/_shared/subtitle-settings-bot.mjs';
const id='10000000-0000-4000-8000-000000000001';
test('all visible choices show names, current checkmark and valid callback lengths',()=>{
 for(const c of Object.keys(SUBTITLE_CHOICES)){const panel=subtitleChoicesMenu(c,SUBTITLE_STYLE_DEFAULT,id,10000),buttons=panel.reply_markup.inline_keyboard.flat();assert.equal(buttons.filter(b=>b.text.startsWith('✓ ')).length,1);for(const [v,label]of SUBTITLE_CHOICES[c].values)assert.ok(buttons.some(b=>b.text.includes(label)));for(const b of buttons)assert.ok(Buffer.byteLength(b.callback_data)<=64);}
 assert.match(subtitleSettingsSummary(SUBTITLE_STYLE_DEFAULT),/متوسط — ۳۲/);assert.match(subtitleChoicesMenu('c',{...SUBTITLE_STYLE_DEFAULT,color:'#AA2233'},id,1).text,/دلخواه #AA2233/);
 for(const [key,index]of [['__proto__',0],['z',999],['f','x'],['c',-1]])assert.throws(()=>subtitleChoiceValue(key,index));
});
async function callback(data,{owner=false,state='confirm'}={}){
 const sends=[],writes=[],filters=[];const job={id,state,style_revision:3,rendered_style_revision:0,subtitle_style:{...SUBTITLE_STYLE_DEFAULT},subtitle_edits:{},style:{...SUBTITLE_STYLE_DEFAULT},revision:3};
 const db={from:()=>({select(){return this},eq(k,v){filters.push([k,v]);return this},maybeSingle:async()=>({data:job})}),rpc:async(name,args)=>{writes.push({name,args});return {data:{ok:true,revision:4}}}};
 await handleSubtitleSettings({db,telegram:async(m,p)=>{sends.push(p);return {result:{ok:true}}},answerCallback:async()=>{},update:{callback_query:{id:'cb',data}},actor:'123',chat:{id:123,type:'private'},ownerIds:owner?['123']:[]});return {sends,writes,filters};
}
test('opening old category buttons shows options without cycling or saving',async()=>{
 for(const category of Object.keys(SUBTITLE_CHOICES)){const r=await callback('ig:ss:'+category+':'+id+':3');assert.equal(r.writes.length,0);assert.match(r.sends.at(-1).text,/انتخاب فعلی/);assert.ok(r.filters.some(([k,v])=>k==='actor_id'&&v==='123'));}
});
test('explicit choice saves only selected property and retains all other settings',async()=>{
 const r=await callback('ig:ss:set:'+id+':3:z:0');assert.equal(r.writes.length,1);assert.equal(r.writes[0].args.p_style.size,24);assert.equal(r.writes[0].args.p_style.font,'bold');assert.equal(r.writes[0].args.p_preview,false);assert.equal(r.writes[0].args.p_owner,false);assert.ok(r.sends[0].reply_markup.inline_keyboard.flat().some(b=>b.text==='✓ کوچک — ۲۴'));assert.ok(r.sends[0].reply_markup.inline_keyboard[0][0].callback_data.includes(':4:z:'));
});
test('stale buttons and invalid options cannot write; shared choices remain owner-only',async()=>{
 for(const data of ['ig:ss:set:'+id+':2:f:0','ig:ss:set:'+id+':3:f:99','ig:ss:f:g:3'])assert.equal((await callback(data)).writes.length,0);
 const owner=await callback('ig:ss:set:g:3:f:0',{owner:true});assert.equal(owner.writes[0].args.p_job,null);assert.equal(owner.writes[0].args.p_owner,true);assert.equal(owner.writes[0].args.p_style.font,'regular');
});

test('preset gallery is visible before saving and choice carries next-stage controls in same message',async()=>{const opened=await callback('ig:ss:q:'+id+':3');assert.equal(opened.sends[0].media.length,4);assert.equal(opened.writes.length,0);const selected=await callback('ig:ss:set:'+id+':3:q:1');const photo=selected.sends.find(x=>x.photo);assert.ok(photo.photo.endsWith('/gold.jpg'));assert.ok(photo.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='ig:fa:confirm:'+id));assert.equal(selected.writes[0].args.p_style.theme,'gold');});

test('changing an already translated video shows fresh preview action and withholds premature apply',async()=>{const r=await callback('ig:ss:set:'+id+':3:q:2',{state:'review'});const rows=r.sends.find(x=>x.photo).reply_markup.inline_keyboard.flat();assert.ok(rows.some(b=>b.callback_data==='ig:ss:preview:'+id+':4'));assert.ok(!rows.some(b=>b.callback_data==='ig:fa:apply:'+id));assert.equal(r.writes.length,1);});
