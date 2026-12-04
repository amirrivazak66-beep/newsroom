import {test} from 'node:test';import assert from 'node:assert/strict';
import {aiCostRange,formatAiCostReport} from '../supabase/functions/_shared/ai-cost-report.mjs';
import {readFileSync} from 'node:fs';
test('report range matches UTC provider day and month',()=>{
 assert.equal(aiCostRange('today',new Date('2026-11-29T22:00:00Z')).p_from,'2026-11-29T00:00:00.000Z');
 assert.equal(aiCostRange('month',new Date('2026-11-29T22:00:00Z')).p_from,'2026-11-01T00:00:00.000Z');
});
test('Telegram shows cost currencies, per-work price, unpriced warnings and reported credit',()=>{
 const s=formatAiCostReport({from:'2026-11-01',until:'2026-11-30',settings:{fx_toman:303000},total_usd:0.1,total_toman:30300,total_rial:303000,rows:[{label:'تولید پوستر',requests:1,usd:0.1,toman:30300,rial:303000,unit_usd:0.1,unit_toman:30300,unpriced:1}],credit:{reported_topups_toman:1818000,reported_topups_usd:6,estimated_remaining_usd:5.9,unpriced_events:1}});
 for(const word of ['تولید پوستر','تومان','۱٬۸۱۸٬۰۰۰','نامشخص','موجودی رسمی OpenAI نیست'])assert.ok(s.includes(word));assert.ok(!s.includes('$'));
});
test('cost API verifies existing admin MFA/session before any database/report action',()=>{
 const s=readFileSync(new URL('../supabase/functions/radin-ai-costs/index.ts',import.meta.url),'utf8');assert.ok(s.indexOf('if(!auth.ok)')<s.indexOf('const body=JSON.parse'));assert.match(s,/authorizeWebAdmin/);assert.match(s,/ignoreDuplicates:true/);
});
