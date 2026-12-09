import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {deliverApprovedArtwork} from '../supabase/functions/radin-instagram-production/approved-artwork.ts';

beforeEach(t=>{
 t.mock.method(globalThis,'fetch',()=>assert.fail('no sending before claim/hash validation'));
});

test('approved artwork reuses ready receipts and never repeats delivery; no provider request',async()=>{
 const job={state:'ready',outputs:[{preview_id:55}]};
 const result=await deliverApprovedArtwork({db:{},job,botToken:'test'});
 assert.equal(result.reused,true);
 assert.equal(result.job,job);
});

test('manual asset requires explicit approval and matching bytes before claiming a job',async()=>{
 const db={from:()=>assert.fail('invalid asset must not claim')};
 const receipt={approved:true,sha256:'a'.repeat(64),png_base64:btoa('incorrect PNG bytes at least 24 characters')};
 await assert.rejects(deliverApprovedArtwork({db,job:{state:'review',provider_receipt:{}},botToken:'test'}),/approved_artwork_unavailable/);
 await assert.rejects(deliverApprovedArtwork({db,job:{state:'review',provider_receipt:{manual_artwork:receipt}},botToken:'test'}),/approved_artwork_invalid/);
});

test('a supplied approved caption must match the saved copy before claim or send',async()=>{
 const db={from:()=>assert.fail('mismatched caption must not claim')};
 const receipt={approved:true,sha256:'a'.repeat(64),png_base64:'AAAA',telegram_caption:'تغییر پس از تأیید'};
 const job={state:'review',copy:{caption:'تأیید قبلی'},provider_receipt:{manual_artwork:receipt}};
 await assert.rejects(deliverApprovedArtwork({db,job,botToken:'test'}),/approved_artwork_caption_invalid/);
});
