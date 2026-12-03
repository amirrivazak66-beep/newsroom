import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildNewsroomMenu} from '../supabase/functions/_shared/bot-menu.mjs';
const texts=menu=>menu.keyboard.flat().map(b=>b.text);
test('admin menu retains every existing command, with non-destructive button styling',()=>{
 const menu=buildNewsroomMenu(true);const labels=texts(menu);
 for(const text of ['📨 ثبت خبر','🗓️ صف انتشار','📚 تاریخچه خبرها','💳 هزینه کارهای AI','⚙️ تنظیمات ربات','👤 حساب کاربری','ℹ️ راهنما و قوانین','💬 پشتیبانی'])assert.ok(labels.includes(text));
 assert.equal(menu.keyboard[0][0].style,'primary');assert.equal(menu.keyboard[1][0].style,'success');assert.ok(menu.keyboard.flat().every(b=>!b.icon_custom_emoji_id));assert.equal(menu.is_persistent,true);
});
test('trial and non-admin menus preserve permissions and do not expose admin controls',()=>{
 for(const active of [false,true]){
  const menu=buildNewsroomMenu(false,active);assert.equal(menu.keyboard[0][0].text,active?'📨 ثبت خبر':'🔐 ثبت‌نام و شروع آزمایشی');
  assert.ok(!texts(menu).includes('⚙️ تنظیمات ربات'));assert.ok(!texts(menu).includes('🗓️ صف انتشار'));
 }
});
test('Premium icons stay disabled by default and require an explicit opt-in and valid identifier',()=>{
 const icons={submit:'5368324170671202286'};
 assert.equal(buildNewsroomMenu(true,false,{icons}).keyboard[0][0].icon_custom_emoji_id,undefined);
 assert.equal(buildNewsroomMenu(true,false,{icons,customEmojiEnabled:true}).keyboard[0][0].icon_custom_emoji_id,icons.submit);
 assert.equal(buildNewsroomMenu(true,false,{icons:{submit:'<bad>'},customEmojiEnabled:true}).keyboard[0][0].icon_custom_emoji_id,undefined);
});
import {readFileSync} from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
test('deployed owner and assistant menus both expose subtitle settings; public users do not',()=>{
 const source=readFileSync(new URL('../supabase/deployments/current/radin-telegram-webhook/index.ts',import.meta.url),'utf8'),start=source.indexOf('  const mainMenuReplyMarkup ='),end=source.indexOf('  const answerCallback =',start);
 assert.ok(start>0&&end>start);const code=stripTypeScriptTypes(source.slice(start,end)+'\nresult=mainMenuReplyMarkup(isStaff);');
 for(const role of ['owner','assistant','public']){const c={buildNewsroomMenu,requestIsOwner:role==='owner',requestCanManageEconomicTemplate:false,isStaff:role!=='public',result:null};vm.runInNewContext(code,c);assert.equal(c.result.keyboard.flat().some(b=>b.text==='🎨 تنظیمات زیرنویس'),role!=='public');}
});
