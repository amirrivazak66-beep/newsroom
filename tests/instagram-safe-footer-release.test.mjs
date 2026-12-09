import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { instagramPublicationPlan } from '../supabase/functions/_shared/instagram-media.mjs';

const script = fileURLToPath(new URL('../scripts/prepare-instagram-safe-footer-release.mjs', import.meta.url));

test('safe-footer release bundles validate original Instagram files and retain older padded media', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'safe-footer-release-test-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const output = join(tmp, 'release');
  const prepared = spawnSync(process.execPath, [script, output], { encoding: 'utf8' });
  assert.equal(prepared.status, 0, prepared.stderr);

  const readBundle = slug => readFileSync(join(output, slug, 'index.ts'), 'utf8');
  for (const slug of ['radin-publish-news', 'radin-telegram-webhook', 'radin-media-watermark']) {
    const js = stripTypeScriptTypes(readBundle(slug));
    const check = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: js, encoding: 'utf8' });
    assert.equal(check.status, 0, `${slug}\n${check.stderr}`);
  }

  const payload = {
    title: 'خبر تولید', body: 'گزارش تولید منطقه', source_type: 'instagram',
    source_name: 'sample_account', instagram_mode: 'original', graphic_url: '', original_image_url: '',
    instagram_media: [{ index: 0, type: 'photo', file_id: 'telegram_photo_safe_footer' }],
  };
  for (const slug of ['radin-publish-news', 'radin-telegram-webhook']) {
    const validator = readBundle(slug).match(/^export function editorialPublishError\([\s\S]*?^}/m)[0];
    const js = stripTypeScriptTypes(validator.replace(/^export /, ''));
    const check = new Function('instagramPublicationPlan', `${js}\nreturn editorialPublishError;`)(instagramPublicationPlan);
    assert.equal(check(payload, '@RadinNews'), null, slug);
    assert.equal(check({ ...payload, instagram_media: [] }, '@RadinNews'), 'instagram_manifest_invalid', slug);
    assert.equal(check({ ...payload, instagram_mode: 'poster' }, '@RadinNews'), 'editorial_graphic_missing', slug);
  }

  const watermark = readBundle('radin-media-watermark');
  assert.match(watermark, /l_newsroom:radin-safe-footer-v2/);
  assert.match(watermark, /instagramFooter\?INSTAGRAM_SAFE_FOOTER_LINKS/);
  assert.match(watermark, /!\(instagramFooter&&m\.watermark_version==='radin-safe-footer-v1'\)/);
});
