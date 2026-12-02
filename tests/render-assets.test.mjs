import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const file=readFileSync(new URL('../supabase/functions/radin-instagram-export/index.ts',import.meta.url),'utf8');
const assets=stripTypeScriptTypes(file.slice(file.indexOf('let wasmReady:'),file.indexOf('function escSvg')));
test('font loads overlap and concurrent callers share a single load; failed load can recover',async()=>{
 let requests=0,fail=true;const pending=[];
 const ctx={AbortSignal,Uint8Array,initWasm:async()=>{},fetch:async()=>{requests++;if(fail)throw Error('temporary');return await new Promise(resolve=>pending.push(resolve));}};
 vm.createContext(ctx);vm.runInContext(assets,ctx);
 await assert.rejects(vm.runInContext('ensureFonts()',ctx));fail=false;
 const first=vm.runInContext('ensureFonts()',ctx),second=vm.runInContext('ensureFonts()',ctx);
 assert.equal(pending.length,2);assert.equal(requests,4);
 for(const resolve of pending)resolve(new Response(new Uint8Array(30000)));
 await Promise.all([first,second]);await vm.runInContext('ensureFonts()',ctx);assert.equal(requests,4);
});
