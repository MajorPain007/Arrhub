import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { markupOf, mediaBlocks, phoneRules, read, rules, styleOf, desktopRules } from './testkit.ts';

const sel = (rs: { selector: string; body: string }[], s: string) =>
  rs.filter((r) => r.selector.split(',').map((x) => x.trim()).includes(s)).map((r) => r.body).join('\n');

test('the library footer ends 8px above the window edge, level with sidebar and header', () => {
  const foot = sel(rules(styleOf(read('pages/Library.svelte'))), '.foot');
  const bottom = foot.match(/(?:^|[;\s])bottom\s*:\s*([^;]+);/)?.[1] ?? '';
  const margin = foot.match(/(?:^|[;\s])margin(?:-bottom)?\s*:\s*([^;]+);/g) ?? [];
  const pulled = margin.some((m) => /calc\(\s*var\(--s4\)\s*\*\s*-1\s*\)|-\s*var\(--s4\)|-16px/.test(m) && m.split(/\s+/).length > 1);
  const gap = /var\(--float-gap\)/.test(bottom);
  assert.ok(gap || pulled, 'the footer must cancel the 16px content padding or use var(--float-gap)');
  assert.ok(gap, 'sticky bottom is var(--float-gap)');
  assert.ok(/margin[^:]*:[^;]*(-1|-\s*var|-16px)/.test(foot), 'a negative bottom margin cancels the content padding');
});

test('the open phone search takes the round shape of the header without a safe-area padding', () => {
  const css = styleOf(read('components/SearchBox.svelte'));
  const box = sel(phoneRules(css), '.search.open .box');
  assert.match(box, /border-radius\s*:\s*var\(--float-radius-phone\)/);
  const padding = box.match(/(?:^|[;\s])padding\s*:\s*([^;]+);/)?.[1] ?? '';
  assert.doesNotMatch(padding, /--safe-top/);
  assert.match(box, /(?:^|[;\s])top\s*:\s*0\s*;/);
});

test('the phone toolbar is a floating element and has no glass block of its own', () => {
  const src = read('components/Toolbar.svelte');
  assert.match(markupOf(src), /class="toolbar float\b|class="float toolbar\b|class="toolbar[^"]*\bfloat\b/);
  const css = styleOf(src);
  const own = [...desktopRules(css), ...phoneRules(css)].filter((r) => r.selector.split(',').some((x) => /^\.toolbar(\.\w+)*$/.test(x.trim())));
  assert.ok(own.length > 0);
  for (const r of own) {
    for (const p of ['backdrop-filter', 'background', 'box-shadow', 'background-image']) {
      assert.doesNotMatch(r.body, new RegExp(`(?:^|[;\\s{])${p}\\s*:`), `${r.selector} ${p}`);
    }
  }
  const phone = sel(phoneRules(css), '.toolbar');
  assert.match(phone, /(margin-top|top)\s*:[^;]*var\(--float-gap\)/);
});

function floats(): { file: string; src: string }[] {
  const out: { file: string; src: string }[] = [];
  for (const dir of ['components', 'pages']) {
    for (const f of readdirSync(new URL(`./${dir}/`, import.meta.url)).filter((n) => n.endsWith('.svelte'))) {
      out.push({ file: `${dir}/${f}`, src: read(`${dir}/${f}`) });
    }
  }
  return out;
}

test('floating elements get their glass only from .float in app.css', () => {
  let seen = 0;
  for (const { file, src } of floats()) {
    if (!src.includes('<style')) continue;
    const m = markupOf(src);
    const css = styleOf(src);
    const all = [...desktopRules(css), ...phoneRules(css), ...mediaBlocks(css).flatMap((b) => rules(b.css))];
    for (const tag of m.matchAll(/<(\w+)\b([^>]*\bclass="([^"]*\bfloat\b[^"]*)"[^>]*)>/g)) {
      seen++;
      const classes = tag[3].split(/\s+/).filter((c) => c && c !== 'float');
      const hits = all.filter((r) =>
        r.selector.split(',').some((s) => {
          const last = s.trim().split(/[\s>+~]+/).pop() ?? '';
          return classes.some((c) => last.includes(`.${c}`)) || last.startsWith(tag[1]);
        }),
      );
      for (const r of hits) {
        assert.doesNotMatch(r.body, /(?:^|[;\s])(background|box-shadow)\s*:/, `${file} ${r.selector}`);
      }
    }
  }
  assert.ok(seen >= 3);
});
