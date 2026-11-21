import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pub = new URL('../../public/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', pub), 'utf8'));
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

test('the manifest starts arrhub as a standalone app', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.name && manifest.short_name);
});

test('every icon of the manifest exists and the sizes needed for installing are present', () => {
  for (const icon of manifest.icons) assert.ok(existsSync(new URL(icon.src.slice(1), pub)), icon.src);
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
});

test('index.html links the manifest and the icons that exist', () => {
  for (const file of ['manifest.json', 'icon.svg', 'icon-192.png']) {
    assert.ok(html.includes(`href="/${file}"`), file);
    assert.ok(existsSync(new URL(file, pub)), file);
  }
});
