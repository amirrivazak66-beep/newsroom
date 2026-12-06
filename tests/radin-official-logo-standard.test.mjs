import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {RADIN_OFFICIAL_LOGO_SPEC as logo,RADIN_INFOGRAPHIC_LOGO_BASE64 as artwork} from '../supabase/functions/radin-infographic-studio/radin-logo.mjs';

test('approved shared mark stays high-resolution, transparent and unredrawn', () => {
 const png=Buffer.from(artwork,'base64');
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),logo.width);
 assert.equal(png.readUInt32BE(20),logo.height);
 assert.ok(logo.width>=720 && logo.height>=540);
 assert.equal(png[24],8); assert.equal(png[25],6);
 assert.equal(createHash('sha256').update(png).digest('hex'),'e70951c4a9d2ae24609f773167e4f2969944e947cdb685fa7bb836233c3847c0');
 const master=readFileSync(new URL('../'+logo.master,import.meta.url));
 assert.equal(createHash('sha256').update(master).digest('hex'),'ed953a9ab269a2697b0f35494a0907aeb2cd3ebec11b9ad1b8c053e79231c70c');
});

test('poster, map and illustrated and standard Story logo boxes preserve original proportions', () => {
 const names=['reference-poster.mjs','reference-weather-map.mjs','native-reproduction.mjs','story-editorial-illustrated.mjs','story-package-native.mjs'];
 for(const name of names){
  const source=readFileSync(new URL('../supabase/functions/radin-instagram-production/'+name,import.meta.url),'utf8');
  const matches=source.split('\n').filter(l=>l.includes('<image') && /href=.+(?:logo|RADIN_INFOGRAPHIC_LOGO_BASE64)/i.test(l));
  assert.ok(matches.length,name);
  for(const placement of matches)assert.ok(placement.includes('preserveAspectRatio="xMidYMid meet"'),name);
 }
});
