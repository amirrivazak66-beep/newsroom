import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';

for(const fn of ['radin-telegram-webhook','radin-assistant-budget-alerts','radin-preview-queue','radin-scheduled-publisher','radin-infographic-studio','radin-instagram-production','radin-media-watermark','radin-instagram-import'])test(fn+' parses as one module, including all embedded helpers',()=>{
 const source=readFileSync(new URL('../supabase/deployments/current/'+fn+'/index.ts',import.meta.url),'utf8');
 const js=stripTypeScriptTypes(source);
 const result=spawnSync(process.execPath,['--check','--input-type=module'],{input:js,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});

test('pending Instagram webhook release parses before activation approval',()=>{const source=readFileSync(new URL('../supabase/deployments/pending/radin-telegram-webhook/index.ts',import.meta.url),'utf8');const result=spawnSync(process.execPath,['--check','--input-type=module'],{input:stripTypeScriptTypes(source),encoding:'utf8'});assert.equal(result.status,0,result.stderr);});
