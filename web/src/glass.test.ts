import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8');
const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
const value = (name: string) => root.match(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`))?.[1].trim() ?? '';
const alpha = (rgba: string) => Number(rgba.match(/rgba\([^)]*,\s*([\d.]+)\)/)?.[1]);

test('the window uses the system font first', () => {
  assert.match(value('--font'), /^-apple-system,/);
});

test('corners are rounded like a macOS window', () => {
  assert.ok(parseInt(value('--radius')) >= 10);
  assert.ok(parseInt(value('--radius-lg')) >= 14);
});

test('the fanart stays clearly visible: little blur and a lift in brightness', () => {
  assert.ok(parseInt(value('--ambient-blur')) <= 8);
  assert.match(value('--ambient-lift'), /brightness\(1\.[2-9]/);
});

test('glass is between subtle and medium, set only through variables', () => {
  for (const name of ['--glass', '--glass-side', '--glass-rail', '--glass-bar']) {
    const a = alpha(value(name));
    assert.ok(a >= 0.55 && a <= 0.85, `${name} ${a}`);
  }
  assert.match(value('--lg-filter'), /blur\(1\d px|blur\(1\dpx/);
  assert.match(value('--lg-edge'), /inset 0 1px 0/);
});
