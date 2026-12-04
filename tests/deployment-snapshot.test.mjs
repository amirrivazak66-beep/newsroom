import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('all archived deployment files match their recorded SHA-256 without changing gateway settings',()=>{
 const root=new URL('../supabase/deployments/',import.meta.url);
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
 assert.equal(manifest.functions.length,17);
 for(const fn of manifest.functions){
  assert.ok(Number.isInteger(fn.version)&&fn.version>0);
  assert.equal(typeof fn.verify_jwt,'boolean');
  for(const file of fn.files){
   const url=new URL(file.path,root);
   assert.ok(url.href.startsWith(new URL('current/',root).href));
   assert.equal(createHash('sha256').update(readFileSync(url)).digest('hex'),file.sha256,file.path);
  }
 }
 assert.ok(manifest.functions.some(f=>f.slug==='radin-infographic-studio'));
 assert.equal(manifest.functions.find(f=>f.slug==='radin-ai-costs').verify_jwt,true);
});
