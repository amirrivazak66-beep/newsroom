import assert from "node:assert/strict";
import { test } from "node:test";
import { savedReceiptAvailable } from "../supabase/functions/radin-instagram-production/poster-saved-receipt-view.mjs";
const baseline={state:"failed", error_code:"poster_number_not_in_source", provider_receipt:{status:"completed",output:"private"}};
test("completed receipts expose a recovery choice for guarded number/unit failures only",()=>{
 for(const error_code of ["poster_number_not_in_source","poster_translation_unit_changed","poster_translation_numbers_changed"])
  assert.equal(savedReceiptAvailable({...baseline,error_code}),true);
 for(const p of [{state:"unknown"},{error_code:"poster_read_unknown"},{provider_receipt:{status:"incomplete"}},{provider_receipt:null}])
  assert.equal(savedReceiptAvailable({...baseline,...p}),false);
});
