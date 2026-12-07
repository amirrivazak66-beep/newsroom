import test from 'node:test';
import assert from 'node:assert/strict';
import {stripEditorialPromo} from '../supabase/functions/radin-instagram-production/editorial-promo-policy.mjs';
test('removes end-of-paragraph source credit but retains article content',()=>assert.equal(stripEditorialPromo('شرح داده‌ها. منبع: Example.'),'شرح داده‌ها.'));
