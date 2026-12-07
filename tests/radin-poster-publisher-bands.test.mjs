import test from "node:test";
import assert from "node:assert/strict";
import {wirePosterPublisherBands} from "../supabase/functions/radin-instagram-production/wire-poster-publisher-bands.mjs";
const old=`function translationRowPairs(before,after){
 const keep=l=>!isNonPublicEditorialLine(l)&&!isPublisherContactLine(l);
 const a=before.filter(keep),b=after.filter(keep);
 if(a.length!==b.length)throw Error("alignment");
 return a.map((line,i)=>[line,b[i]]);
}`;
const pair=new Function("isNonPublicEditorialLine","isPublisherContactLine",wirePosterPublisherBands(old)+"\nreturn translationRowPairs;")(()=>false,()=>false);
test("standalone publisher bands never replace verified editorial rows",()=>{
 const en=["Sample Brand   @samplebrand  Follow Us For More","Five useful habits","1 Protect your time.","Build Today. Secure Tomorrow. Smart Money. Strong Future. SAVE THIS POST"];
 const fa=["پنج عادت مفید","۱. از وقت خود محافظت کنید.","امروز بساز. فردا را امن کن. پول هوشمند. آینده قوی."];
 assert.deepEqual(pair(en,fa).map(p=>p[1]),fa.slice(0,2));
 assert.throws(()=>pair(en,fa.filter((_,i)=>i!==1)),/alignment/);
 assert.throws(()=>pair(en.map(x=>x.replace("@samplebrand","@different")),fa),/alignment/);
});
