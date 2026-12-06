/** Pair ordinary manual artwork before any private send/write. Deliberately
 * allow a Telegram-only pack only when that narrower delivery was approved.
 */
export async function verifyManualStoryPair(job,posterSha){
 const receipt=job.provider_receipt?.manual_artwork, a=receipt?.instagram_story;
 if(receipt?.telegram_only===true&&!a)return null;
 if(!a)throw Error('approved_artwork_story_pair_required');
 if(receipt.telegram_only===true)throw Error('approved_artwork_story_pair_conflict');
 if(job.output_count!==1||receipt.approved!==true||receipt.sha256!==posterSha||a.approved!==true||
    a.source_revision!==job.source_revision||a.poster_sha256!==posterSha||
    !/^[a-f0-9]{64}$/u.test(a.sha256??'')||typeof a.png_base64!=='string'||
    a.png_base64.length<32||a.png_base64.length>5000000||!/^iVBORw0KGgo/u.test(a.png_base64))
   throw Error('story_approved_asset_invalid');
 let b;
 try{b=Uint8Array.from(atob(a.png_base64),c=>c.charCodeAt(0));}catch{throw Error('story_approved_asset_invalid');}
 if(b.length<33)throw Error('story_approved_asset_invalid');
 const dims=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 if(dims.getUint32(16)!==1080||dims.getUint32(20)!==1920||hash!==a.sha256)throw Error('story_approved_asset_invalid');
 return {approved:true,source_revision:a.source_revision,poster_sha256:a.poster_sha256,sha256:a.sha256,png_base64:a.png_base64};
}
