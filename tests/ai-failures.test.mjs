import {test} from 'node:test';import assert from 'node:assert/strict';
import {providerErrorCode,previewFailureMessage} from '../supabase/functions/_shared/ai-failures.mjs';
test('expired key is distinct from billing, policy and transient errors',()=>{
 assert.equal(providerErrorCode(401,'Your API key has expired.','image_edit_rejected'),'ai_api_key_expired');
 assert.equal(providerErrorCode(401,'invalid key','rejected'),'ai_authentication_failed');
 assert.equal(providerErrorCode(429,'billing quota exceeded','rejected'),'ai_credits_unavailable');
 assert.equal(providerErrorCode(503,'busy','rejected'),'rejected');
 assert.match(previewFailureMessage('ai_api_key_expired'),/منقضی/);
 assert.match(previewFailureMessage('ai_api_key_expired'),/OPENAI_API_KEY/);
 assert.match(previewFailureMessage('ai_credits_unavailable'),/اعتبار/);
 assert.doesNotMatch(previewFailureMessage('arbitrary sensitive provider error'),/sensitive/);
});
test('budget errors identify the actual limit instead of conflating money and retries',()=>{
 assert.match(previewFailureMessage('ai_budget_retry_limit'),/تلاش مجاز/);
 assert.match(previewFailureMessage('ai_budget_retry_limit'),/مربوط به مبلغ بودجه نیست/);
 assert.match(previewFailureMessage('ai_budget_daily_limit'),/روزانه/);
 assert.match(previewFailureMessage('ai_budget_monthly_limit'),/ماهانه/);
 assert.match(previewFailureMessage('ai_budget_assistant_limit'),/دستیار/);
 assert.match(previewFailureMessage('ai_budget_minimum_balance'),/حداقل/);
 assert.match(previewFailureMessage('ai_budget_request_limit'),/تعداد درخواست/);
});
