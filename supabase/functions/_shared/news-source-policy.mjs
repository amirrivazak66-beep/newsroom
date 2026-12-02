export const MAX_NEWS_SOURCE_URL_LENGTH=2048;
export const NEWS_SOURCE_POLICY_VERSION='2026-11-29-excluded-outlets-v1';
export const BLOCKED_NEWS_SOURCE_DOMAINS=Object.freeze([
 'radiofarda.com','rferl.org','voanews.com','voa.gov','voafarsi.com','persianvoa.com',
 'iranintl.com','iranintl.news','iranintl.tv','iran-international.com',
 'manototv.com','manoto.tv','manoto.news','manotonews.com'
]);
export const BLOCKED_NEWS_SOURCE_NAMES='Radio Farda / رادیو فردا; Voice of America / VOA / صدای آمریکا; Iran International / ایران اینترنشنال; Manoto / Manoto TV / من‌وتو';
const policyText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015]/g,'-').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200d\p{M}]/gu,' ').replace(/\s+/g,' ').trim();
const namedOutlet=/(?:^|[^\p{L}\p{N}])(?:radio[\s_-]*farda|رادیو\s*فردا|voice[\s_-]*of[\s_-]*america|voa(?:news|farsi)?|صدای\s*[اآ]مریکا|iran[\s_-]*international|iranintl|ایران\s*اینترنشنال|اینترنشنال|manoto(?:[\s_-]*(?:tv|news))?)(?=$|[^\p{L}\p{N}])/iu;
const manotoAttribution=/(?:شبکه|تلویزیون|رسانه|کانال|به\s*گزارش|منبع)\s*[:：-]?\s*من\s*و\s*تو|من\s*و\s*تو.{0,35}(?:گزارش|اعلام|به\s*نقل)/iu;
export function blockedNewsSource({url='',title='',text=''}={}){
 if(url){try{const host=new URL(String(url)).hostname.toLowerCase().replace(/\.$/,'');if(BLOCKED_NEWS_SOURCE_DOMAINS.some(d=>host===d||host.endsWith('.'+d)))return true;}catch{}}
 let combined=[url,title,text].filter(Boolean).join(' ');for(let i=0;i<2;i++){try{const decoded=decodeURIComponent(combined);if(decoded===combined)break;combined=decoded;}catch{break;}}
 const normalized=policyText(combined),label=policyText(title);
 return namedOutlet.test(normalized)||manotoAttribution.test(normalized)||/^من\s*و\s*تو(?:\s*(?:نیوز|خبر))?$/.test(label);
}
export function blockedNewsResearch(research){
 return Boolean(research&&(research.sources?.some(s=>blockedNewsSource({url:s.url,title:s.title}))||research.points?.some(p=>blockedNewsSource({text:typeof p==='string'?p:p.text}))));
}
