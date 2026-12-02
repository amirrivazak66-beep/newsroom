import {instagramUrl,normalizeInstagramPost} from './instagram-media.mjs';
import {limitedBody} from './public-fetch.ts';
const igProviderJson=async response=>JSON.parse(new TextDecoder().decode(await limitedBody(response,2*1024*1024)));
export async function apifyInstagramStart(url,key,maxCharge,{fetcher=fetch}={}){
 const canonical=instagramUrl(url);if(!key||!Number.isFinite(maxCharge)||maxCharge<=0||maxCharge>.05)throw Error('instagram_provider_not_configured');
 const response=await fetcher('https://api.apify.com/v2/acts/apify~instagram-scraper/runs?maxTotalChargeUsd='+maxCharge,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),body:JSON.stringify({directUrls:[canonical.url],resultsType:'posts',resultsLimit:1,addParentData:false})});
 const result=await igProviderJson(response);if(!response.ok)throw Error(response.status>=400&&response.status<500?'instagram_provider_rejected':'instagram_provider_start_uncertain');
 if(!/^[A-Za-z0-9]{10,40}$/.test(String(result.data?.id||'')))throw Error('instagram_provider_start_uncertain');return result.data.id;
}
export async function apifyInstagramPoll(runId,url,key,{fetcher=fetch}={}){
 if(!/^[A-Za-z0-9]{10,40}$/.test(runId)||!key)throw Error('instagram_provider_not_configured');
 const get=async path=>{const response=await fetcher('https://api.apify.com/v2/'+path,{headers:{authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('instagram_provider_poll_failed');return igProviderJson(response);};
 const {data:run}=await get('actor-runs/'+runId);const cost=run?.usageTotalUsd!==null&&run?.usageTotalUsd!==undefined&&Number.isFinite(Number(run.usageTotalUsd))&&Number(run.usageTotalUsd)>=0?Number(run.usageTotalUsd):null;
 if(['FAILED','TIMED-OUT','ABORTED'].includes(run?.status))return {state:'failed',cost};
 if(run?.status!=='SUCCEEDED')return {state:'pending',cost};
 if(!/^[A-Za-z0-9]{10,40}$/.test(String(run.defaultDatasetId||'')))throw Error('instagram_provider_dataset_invalid');
 const rows=await get('datasets/'+run.defaultDatasetId+'/items?format=json&clean=true&limit=2');
 return {state:'ready',cost,post:normalizeInstagramPost(rows,instagramUrl(url))};
}
