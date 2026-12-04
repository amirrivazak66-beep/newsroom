import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';

test('deployed webhook parses as one module, including all embedded helpers',()=>{
 const source=readFileSync(new URL('../supabase/deployments/current/radin-telegram-webhook/index.ts',import.meta.url),'utf8');
 const js=stripTypeScriptTypes(source);
 const result=spawnSync(process.execPath,['--check','--input-type=module'],{input:js,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});
