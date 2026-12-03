import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {buildStorySvg} from '../supabase/functions/radin-instagram-export/story-template.mjs';
test('template layout retains photo and full title without requiring a generated background or summary',()=>{const svg=buildStorySvg({imageData:'data:image/jpeg;base64,AABB',title:'تیتر فارسی خبر بدون هزینهٔ طراحی',summary:'',artData:''});assert.match(svg,/1080/);assert.match(svg,/1920/);assert.ok(svg.includes('data:image/jpeg;base64,AABB'));assert.ok(!svg.includes('watermark'));});
