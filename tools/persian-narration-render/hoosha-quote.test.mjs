import {quoteHoosha} from "./hoosha-quote.mjs";
const valid={lines:["آ".repeat(730)],model:"eleven-dialogue-v4",voice:"nima",
serverTariff:{verification:"server_account",model:"eleven-dialogue-v4",voices:["nima"],perThousand:13,version:"example",validUntil:5000},accountRate:{paidToman:1180000,credits:425},now:100};
const assert=(ok)=>{if(!ok)throw new Error("assertion failed")};
const denied=(v)=>{try {quoteHoosha(v)}catch{return}throw new Error("expected rejection")};
const quote=quoteHoosha(valid);assert(quote.maxCredits===10&&quote.maxToman===27765&&quote.expiresAt===5000);
assert(quoteHoosha({...valid,lines:["آ".repeat(1000)]}).maxCredits===13);
assert(quoteHoosha({...valid,lines:["آ".repeat(999),"🎙️آ"]}).maxCredits===14);
assert(quoteHoosha({...valid,lines:["[مکث] فارسی"]}).characters===11);
denied({...valid,serverTariff:{...valid.serverTariff,verification:"chatgpt_catalog"}});
denied({...valid,now:5000});denied({...valid,voice:"unapproved"});denied({...valid,model:"different"});
denied({...valid,lines:["آ".repeat(5001)]});denied({...valid,accountRate:{paidToman:1180000,credits:0}});
