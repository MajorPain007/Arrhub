import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeLink } from './url.ts';

test('safeLink keeps http and https URLs', () => {
  assert.equal(safeLink('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeLink('http://example.com'), 'http://example.com');
  assert.equal(safeLink('HTTPS://example.com/x'), 'HTTPS://example.com/x');
});

test('safeLink rejects every other scheme, relative paths, empty and garbage', () => {
  for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'ftp://example.com', '/relative/path', '//example.com', 'example.com', '', '   ', 'not a url', 'http://']) {
    assert.equal(safeLink(bad), null, bad);
  }
});
