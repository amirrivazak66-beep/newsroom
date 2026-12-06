import test from 'node:test';
import assert from 'node:assert/strict';
import {handleNativeStoryPackageClick,nativeStoryPackageMenu} from '../supabase/functions/_shared/instagram-story-package-click.mjs';
const actor=42,id='622ba90f-82d9-4095-b9be-b76a97662dcd', data='insta:export:'+id;
const cb={data:data+':s',id:'callback-1',from:{id:actor},message:{chat:{id:actor,type:'private'}}};
function setup(callback,claimError=null) {
  const calls={worker:[],insert:[],messages:[],answer:[]};
  const get=handleNativeStoryPackageClick({
    callback,
    db:{from:table=>({insert:async row=>{calls.insert.push({table,row});return {error:claimError}}})},
    callStoryPackage:async args=>{calls.worker.push(args);return {ok:true}},
    answerCallback:async(...a)=>calls.answer.push(a),
    telegram:async(...a)=>calls.messages.push(a),
  });
  return {calls,get};
}
test('only an exact private package click requests a story', async()=>{
  const {calls,get}=setup(cb);
  assert.equal(await get,true);
  assert.deepEqual(calls.worker,[{action:'story_package',actor,id}]);
  assert.equal(calls.insert.length,1);
  assert.equal(calls.messages[0][1].chat_id,actor);
  assert.ok(!JSON.stringify(calls.messages).includes("کاور"));
  assert.equal(calls.messages[0][1].reply_markup,undefined);
});
test('Telegram rendering, apply, cover choices, and other events do not request an Instagram story',async()=>{
  for(const custom of [data,'igp:render:'+id,'igp:apply:'+id,data+':0',data+':c','',data+':i']){
    const {calls,get}=setup({...cb,data:custom});
    assert.equal(await get,false);
    assert.deepEqual(calls.worker,[]);
  }
});
test('group/chat mismatch and replayed callback cannot request a story',async()=>{
  const bad={...cb,message:{chat:{id:actor,type:'group'}}};
  assert.deepEqual(await setup(bad).get,true);
  for(const s of [setup(bad),setup(cb,{code:'23505'})]){
    assert.equal(await s.get,true);
    assert.deepEqual(s.calls.worker,[]);
  }
});

test('opening the package only shows one explicit Story option',()=>{
  const menu=nativeStoryPackageMenu(id);
  assert.deepEqual(menu.reply_markup.inline_keyboard,[[{text:'🖼 ساخت استوری ۹:۱۶',callback_data:data+':s'}]]);
  assert.ok(!JSON.stringify(menu).includes('کاور'));
});
