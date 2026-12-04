import {blockedNewsSource} from './news-source-policy.mjs';
export function instagramBlockedAuthor(value){
 const name=String(value||'').replace(/^@/,'').toLowerCase().replace(/[._-]/g,'');
 return ['radiofarda','radiofardaofficial','voafarsi','voanews','iranintl','iranintltv','iranintlfarsi','iraninternational','iraninternationaltv','manoto','manototv','manotonews'].includes(name);
}
export function instagramUrl(value){
 const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||u.port||!['instagram.com','www.instagram.com','m.instagram.com'].includes(u.hostname.toLowerCase()))throw Error('instagram_url_invalid');
 const m=u.pathname.match(/^\/(?:p|reel|reels)\/([A-Za-z0-9_-]{5,64})\/?$/);if(!m)throw Error('instagram_post_url_required');
 return {shortcode:m[1],url:'https://www.instagram.com/p/'+m[1]+'/'};
}
export function instagramCdnUrl(value){
 const u=new URL(String(value));const host=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||!['cdninstagram.com','fbcdn.net'].some(d=>host===d||host.endsWith('.'+d)))throw Error('instagram_media_host_invalid');return u.href;
}
export function cleanInstagramCaption(value){return String(value||'').normalize('NFKC').replace(/\u0000/g,'').replace(/https?:\/\/[^\s<>]+/gi,'').replace(/(?:^|\s)@[a-z0-9_.]+/gi,' ').trim().slice(0,5000);}
export function normalizeInstagramPost(rows,expected){
 if(!Array.isArray(rows)||rows.length!==1)throw Error('instagram_result_count_invalid');const row=rows[0];
 if(row.error||row.isPrivate===true)throw Error('instagram_content_unavailable');
 if(String(row.shortCode||'')!==expected.shortcode&&instagramUrl(row.url||row.inputUrl).shortcode!==expected.shortcode)throw Error('instagram_result_mismatch');
 const username=String(row.ownerUsername||row.owner?.username||'');if(!/^[A-Za-z0-9_.]{1,30}$/.test(username))throw Error('instagram_author_missing');
 if(instagramBlockedAuthor(username)||blockedNewsSource({url:'https://www.instagram.com/'+username+'/',title:username,text:String(row.caption||'')}))throw Error('blocked_source_policy');
 const children=row.type==='Sidecar'?row.childPosts:null;if(row.type==='Sidecar'&&(!Array.isArray(children)||children.length<2))throw Error('instagram_album_incomplete');
 const list=children||[row];if(list.length>20)throw Error('instagram_album_too_large');
 const media=list.map((m,i)=>{const video=m.type==='Video'||m.isVideo===true;if(!video&&!['Image','Sidecar'].includes(m.type||row.type))throw Error('instagram_media_type_invalid');return {index:i,type:video?'video':'photo',url:instagramCdnUrl(video?m.videoUrl:m.displayUrl),thumbnail:video&&m.displayUrl?instagramCdnUrl(m.displayUrl):null,...(video?{audio_url:m.audioUrl?instagramCdnUrl(m.audioUrl):null}:{})};});
 const date=Date.parse(row.timestamp||'');return {url:expected.url,shortcode:expected.shortcode,username,caption:String(row.caption||'').slice(0,10000),published_at:Number.isFinite(date)?new Date(date).toISOString():null,media};
}
export function validateInstagramStoredMedia(value){
 if(!Array.isArray(value)||!value.length||value.length>20)throw Error('instagram_manifest_invalid');
 return value.map((m,index)=>{if(m.index!==index||!['photo','video'].includes(m.type)||!/^[A-Za-z0-9_-]{10,512}$/.test(String(m.file_id||'')))throw Error('instagram_manifest_invalid');if(m.cover!==undefined&&(m.type!=='video'||!/^https:\/\/gtbrkufbsllbosdyogfx\.supabase\.co\/storage\/v1\/object\/public\/radin-graphics\/(?:watermark\/[a-f0-9/-]+|news\/[a-f0-9-]{36}-(?:economic-)?[0-9]+)\.png$/.test(String(m.cover))))throw Error('instagram_cover_invalid');return {index,type:m.type,file_id:m.file_id,...(m.cover?{cover:m.cover}:{})};});
}
const igEscape=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function instagramPublicationPlan(payload,channel){
 if(instagramBlockedAuthor(payload.source_name)||blockedNewsSource({title:payload.source_name,text:payload.body}))throw Error('blocked_source_policy');
 const media=validateInstagramStoredMedia(payload.instagram_media);const title=cleanInstagramCaption(payload.title),body=cleanInstagramCaption(payload.body);
 if(!title||!body||!/^@[A-Za-z0-9_]{5,32}$/.test(channel))throw Error('instagram_text_invalid');
 const signature=channel.toLowerCase()==='@radinnews'?'📣 @RadinNews| khabarradin.ir':'📣 '+channel;
 const full=[title,body,signature].join('\n\n'),long=Array.from(full).length>950;
 const caption=long?igEscape(title.slice(0,300))+'\n\nادامهٔ متن در پاسخ همین خبر\n\n'+igEscape(signature):igEscape(full);
 const plan=[];let at=0;while(at<media.length){const left=media.length-at,count=left===11?9:Math.min(10,left);const group=media.slice(at,at+count).map(m=>({type:m.type,media:m.file_id,...(m.type==='video'?{supports_streaming:true,...(m.cover?{cover:m.cover}:{})}:{})}));if(at===0)Object.assign(group[0],{caption,parse_mode:'HTML'});
  plan.push(count===1?{method:group[0].type==='video'?'sendVideo':'sendPhoto',body:{[group[0].type==='video'?'video':'photo']:group[0].media,...(at===0?{caption,parse_mode:'HTML'}:{}),...(group[0].type==='video'?{supports_streaming:true,...(group[0].cover?{cover:group[0].cover}:{})}:{})}}:{method:'sendMediaGroup',body:{media:group}});at+=count;
 }
 if(long){const chars=Array.from(full);for(let i=0;i<chars.length;i+=1600)plan.push({method:'sendMessage',body:{text:igEscape(chars.slice(i,i+1600).join('')),parse_mode:'HTML',disable_web_page_preview:true}});}
 return plan;
}
