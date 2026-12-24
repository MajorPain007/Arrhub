import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, rules, styleOf } from './testkit.ts';

const limited = /max-(width|inline-size)|(?<![\w-])(width|inline-size)\s*:\s*(min|clamp|fit-content|\d)/;

test('every way to limit the width of a page is found, also inside a media query', () => {
  for (const body of ['max-width: 900px', 'max-inline-size: 60rem', 'width: min(100%, 900px)', 'inline-size: clamp(1px, 2vw, 3px)', 'width: 900px']) {
    const [r] = rules(`@media (min-width: 1200px) {\n  .page {\n    ${body};\n  }\n}`);
    assert.equal(r.selector, '.page');
    assert.match(r.body, limited, body);
  }
  for (const body of ['width: auto', 'min-width: 0', 'border-width: 1px']) assert.doesNotMatch(body, limited, body);
});

for (const page of ['Dashboard', 'Activity', 'Detail']) {
  test(`${page} page uses the full width like Library`, () => {
    const found = rules(styleOf(read(`pages/${page}.svelte`))).filter((r) => /(^|[\s,])\.page\b/.test(r.selector));
    assert.ok(found.length > 0, 'no .page rule found');
    for (const r of found) assert.doesNotMatch(r.body, limited, r.selector);
  });
}
