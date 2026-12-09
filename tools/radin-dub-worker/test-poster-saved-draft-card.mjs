import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const patch=readFileSync(new URL("./webhook-poster-saved-draft-recovery.patch",import.meta.url),"utf8");
const matched=patch.match(/^\+    if\((job\.state==='failed'&&job\.saved_receipt_available===true.*)\)\{$/m);
assert.ok(matched);
const show=Function("job","return "+matched[1]);
test("an existing receipt exposes an in-bot review without another paid read",()=>{
assert.equal(show({state:"failed",saved_receipt_available:true,error_code:"poster_number_not_in_source"}),true);
assert.equal(show({state:"failed",saved_receipt_available:true,error_code:"poster_translation_unit_changed"}),true);
assert.match(patch,/igp:status:/);
assert.match(patch,/بدون خواندن یا هزینهٔ دوباره/);
});
test("an unknown outcome or absent receipt does not offer a blind continuation",()=>{
assert.equal(show({state:"unknown",saved_receipt_available:true,error_code:"poster_number_not_in_source"}),false);
assert.equal(show({state:"failed",saved_receipt_available:false,error_code:"poster_number_not_in_source"}),false);
});
