const recoverableNumericCodes=new Set(["poster_number_not_in_source","poster_translation_unit_changed","poster_translation_numbers_changed"]);
export function savedReceiptAvailable(job){
 return job?.state==="failed"&&recoverableNumericCodes.has(job.error_code)&&job.provider_receipt?.status==="completed";
}
