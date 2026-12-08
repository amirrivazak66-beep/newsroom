import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialPublishError} from '../supabase/functions/_shared/editorial.ts';
import {instagramPublicationPlan} from '../supabase/functions/_shared/instagram-media.mjs';
const p={title:'خبر',body:'متن طولانی خبر '.repeat(130),graphic_url:'https://test.invalid/image.png',original_image_url:'',source_type:'instagram',source_name:'sample_account',instagram_mode:'original',instagram_media:[{index:0,type:'photo',file_id:'telegram_photo_safe_footer'}]};
test('safe footer can be queued without a separate original cover URL',()=>{
 assert.equal(editorialPublishError(p,'@RadinNews'),null);
 const plan=instagramPublicationPlan(p,'@RadinNews');
 assert.equal(plan[0].method,'sendPhoto');
 assert.ok(plan.slice(1).length>0&&plan.slice(1).every(x=>x.method==='sendMessage'));
});
test('unverified media, excluded sources, and ordinary missing covers still fail',()=>{
 assert.equal(editorialPublishError({...p,instagram_media:[]},'@RadinNews'),'instagram_manifest_invalid');
 assert.equal(editorialPublishError({...p,source_name:'voafarsi'},'@RadinNews'),'blocked_source_policy');
 assert.equal(editorialPublishError({...p,instagram_mode:'poster'},'@RadinNews'),'editorial_graphic_missing');
});