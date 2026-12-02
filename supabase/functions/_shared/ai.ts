import { PipelineError } from './diagnostics.ts';
import { guardedAiRequest } from './ai-budget-guard.mjs';
export async function budgetedAiFetch(db:any,itemId:string,url:string,options:RequestInit):Promise<Response>{
 return guardedAiRequest(db,itemId,url,options,{makeError:(message:string)=>new PipelineError(message,/timeout|unavailable|invalid_response/.test(message)?503:402)});
}
