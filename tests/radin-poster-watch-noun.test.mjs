import assert from "node:assert/strict";
import {test} from "node:test";
import {watchNounUnits} from "../supabase/functions/radin-instagram-production/poster-watch-noun-units.mjs";
const faUnit=/ساعت/u;
test("wristwatch nouns in parallel device phrases are not hour units",()=>{
 for(const [a,b] of [["Wear watches","ساعت می‌پوشم"],["Look at watches","به ساعت‌ها نگاه می‌کنم"],
 ["I love watches","ساعت‌ها را دوست دارم"],["Talk about watches","در مورد ساعت‌ها صحبت می‌کنم"]])
   assert.equal(faUnit.test(watchNounUnits(a,b)),false);
});
test("quantified durations and added bare duration context remain detectable",()=>{
 for(const [a,b] of [["I waited 2 hours","۲ ساعت منتظر ماندم"],
 ["I looked at watches for 2 hours","به ساعت‌ها ۲ ساعت نگاه کردم"],
 ["Look at watches","به ساعت‌ها نگاه می‌کنم؛ ساعت‌ها منتظر می‌مانم"],
 ["Clouds look different","۲ ساعت به ابرها نگاه کردم"]])
   assert.equal(faUnit.test(watchNounUnits(a,b)),true);
});
