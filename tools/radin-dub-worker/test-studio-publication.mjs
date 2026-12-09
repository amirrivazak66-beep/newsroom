import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path)=>readFileSync(new URL(path,import.meta.url),'utf8');
const callback=read('./webhook-studio-publication.patch').split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++')).map(l=>l.slice(1)).join('\n');
const exec=new Function('context','return (async()=>{const {data,chat,cb,actor,ownerIds,telegram,answerCallback,db,offerPosterChoice}=context;'+callback+'})()');
const job='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
async function attempt({actor=12345,type='private',message=27,result={data:{ok:true,item_id:'approved-draft',token:'123456789abc'}}}={}){
 const calls=[];
 await exec({data:'ig:fa:dpub:'+job,chat:{type,id:actor},cb:{id:'callback',message:{message_id:message}},actor,ownerIds:[12345],
  answerCallback:async()=>{},telegram:async(...a)=>calls.push(a),db:{rpc:async(...a)=>{calls.push(a);return result;}},
  offerPosterChoice:async(...a)=>calls.push(['cover',...a])});
 return calls;
}
test('only private owner can choose a cover for the received branded video',async()=>{
 for(const a of [{actor:88888},{type:'group'},{message:0}])assert.deepEqual(await attempt(a),[]);
 assert.deepEqual(await attempt(),[['adopt_radin_studio_preview',{p_actor:12345,p_job:job,p_message:27}],['cover','approved-draft',12345,'123456789abc']]);
});
test('stale or already adopted requests do not start a second stage',async()=>{
 for(const result of [{data:{error:'studio_receipt_stale'}},{data:{ok:true,item_id:'approved-draft',token:null}}]){
  const calls=await attempt({result});assert.equal(calls.length,2);assert.equal(calls[1][0],'sendMessage');
 }
});
