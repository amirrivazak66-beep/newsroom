import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = new URL('../', import.meta.url);
const archive = new URL('supabase/deployments/', root);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', archive), 'utf8'));
const editorial = readFileSync(new URL('supabase/functions/_shared/editorial.ts', root), 'utf8');
const watermark = readFileSync(new URL('supabase/functions/_shared/media-watermark.mjs', root), 'utf8');
const watermarkEndpoint = readFileSync(new URL('supabase/functions/radin-media-watermark/index.ts', root), 'utf8');
const sha256 = content => createHash('sha256').update(content).digest('hex');

function uniqueMatch(source, pattern) {
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(`Expected one match for ${pattern}, found ${matches.length}`);
  return matches[0];
}

function replaceWithSource(bundle, archivedPattern, source, sourcePattern = archivedPattern) {
  const archived = uniqueMatch(bundle, archivedPattern);
  const replacement = uniqueMatch(source, sourcePattern)[0];
  return bundle.slice(0, archived.index) + replacement + bundle.slice(archived.index + archived[0].length);
}

function patchEditorial(bundle) {
  const payloadType = /^export type EditorialPayload = .*$/gm;
  const publishError = /^export function editorialPublishError\([\s\S]*?^}/gm;
  bundle = replaceWithSource(bundle, payloadType, editorial);
  return replaceWithSource(bundle, publishError, editorial);
}

function patchWatermark(bundle) {
  const archivedTransform = /^function instagramSafeFooterTransform\([\s\S]*?^}/gm;
  const currentTransform = /^const INSTAGRAM_SAFE_FOOTER_VERSION[\s\S]*?^}/gm;
  const source = watermark.replace(/^export /gm, '');
  bundle = replaceWithSource(bundle, archivedTransform, source, currentTransform);
  for (const updatedLine of [
    /^ +const version=instagramFooter\?.*$/gm,
    /^ +const geometry=type==='video'\?.*form\.append\('caption',.*$/gm,
    /^ +const media=\[\];.*expected=instagramFooter\?.*$/gm,
  ]) {
    bundle = replaceWithSource(bundle, updatedLine, watermarkEndpoint);
  }
  return bundle;
}

const patches = {
  'radin-media-watermark': patchWatermark,
  'radin-publish-news': patchEditorial,
  'radin-telegram-webhook': patchEditorial,
};

const output = process.argv[2];
if (!output) throw new Error('Supply a new output directory for the release bundles.');

const functions = Object.entries(patches).map(([slug, patch]) => {
  const baseline = manifest.functions.find(entry => entry.slug === slug);
  if (!baseline) throw new Error(`Missing archived function ${slug}`);
  const files = baseline.files.map(file => {
    const archived = readFileSync(new URL(file.path, archive));
    if (sha256(archived) !== file.sha256) throw new Error(`Archive checksum mismatch for ${file.path}`);
    const content = file.name === 'index.ts' ? patch(archived.toString('utf8')) : archived;
    return { path: join(slug, file.name), sha256: sha256(content), content };
  });
  return {
    slug,
    base_version: baseline.version,
    verify_jwt: baseline.verify_jwt,
    import_map: baseline.import_map,
    files,
  };
});

const destination = resolve(output);
mkdirSync(destination);
for (const fn of functions) {
  mkdirSync(join(destination, fn.slug));
  for (const file of fn.files) writeFileSync(join(destination, file.path), file.content);
}
const release = functions.map(fn => ({ ...fn, files: fn.files.map(({ path, sha256 }) => ({ path, sha256 })) }));
writeFileSync(join(destination, 'manifest.json'), JSON.stringify({ functions: release }, null, 2) + '\n');
