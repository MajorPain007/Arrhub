import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';

const root = new URL('./', import.meta.url);

const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split(sep).join('/'))
  .filter((f) => /\.(?:svelte|ts)$/.test(f) && !f.endsWith('.test.ts') && !f.startsWith('lang/'))
  .sort();

const kept: Record<string, string[]> = {
  'components/AuthCard.svelte': ['arr', 'hub'],
  'components/Blocklist.svelte': ['Usenet', 'Torrent'],
  'components/CustomFormats.svelte': ['Custom Formats'],
  'components/IndexerIndex.svelte': ['/ /api'],
  'components/ProviderArea.svelte': [' - Copy'],
  'components/RecordArea.svelte': ['rows '],
  'components/SabRSS.svelte': ['Feed'],
  'components/TagInput.svelte': ['Backspace', 'Tab'],
  'components/SabServers.svelte': [' (SSL)', 'SSL'],
  'lib/applang.ts': ['English', 'German', 'French', 'Spanish', 'Italian', 'Dutch', 'Portuguese', 'Polish', 'Czech', 'Slovak', 'Hungarian', 'Romanian', 'Bulgarian', 'Croatian', 'Serbian', 'Bosnian', 'Greek', 'Turkish', 'Russian', 'Ukrainian', 'Lithuanian', 'Estonian', 'Finnish', 'Swedish', 'Danish', 'Norwegian', 'Icelandic', 'Catalan', 'Arabic', 'Hebrew', 'Persian', 'Hindi', 'Tamil', 'Thai', 'Vietnamese', 'Indonesian', 'Japanese', 'Korean', 'Chinese'],
  'lib/manualimport.ts': ['Move'],
  'lib/releases.ts': ['Freeleech', 'Halfleech', 'Double Upload', 'Internal', 'Scene', 'Freeleech 75%', 'Freeleech 25%', 'Nuked', 'Subtitles'],
  'pages/LibraryImport.svelte': ['/tv shows', '/tv shows/the simpsons', '/movies/the matrix'],
  'lib/clientlog.ts': [', memory  MB of  MB', 'tab probably crashed or was ended by the browser', 'last sign of life ', '. , x, last , first ', 'page: ', 'version: ', 'browser: ', 'message: ', 'arrhub browser errors ()'],
  'lib/contrast.ts': ['unknown color '],
  'lib/epcolumns.ts': ['Freeleech', 'Halfleech', 'Internal', 'Scene', 'Nuked'],
  'lib/facts.ts': ['RT', 'Trakt'],
  'lib/glass.ts': ['Chromium'],
  'lib/library.ts': ['NFD'],
  'lib/mediasearch.ts': ['Japanese'],
  'lib/sab.ts': ['Default', 'None', 'Auto', 'Light', 'Night', 'remaining asc', 'remaining_bytes asc', 'avg_age desc', 'avg_age asc', 'name asc', 'name desc', 'size asc', 'size desc', 'Apprise', 'Prowl', 'Pushover', 'Pushbullet', 'GuessIt ', 'DTS'],
  'lib/sabrss.ts': ['<tr class="infoTableSeperator">', 'config narrow'],
  'lib/tokens.ts': ['Title', 'Year', 'Simple', 'Full'],
  'pages/Api.svelte': ['openapi.json'],
};

const names = /\b(?:arrhub|OIDC|URL|HTTPS?|ID|Escape|Enter|GET|POST|PUT|DELETE|KB|MB|GB|TB|ms|min|px|Sonarr|Radarr|Prowlarr|Seerr)\b/g;

const technical = new Set(['class', 'style', 'href', 'src', 'type', 'id', 'name', 'for', 'role', 'rel', 'target', 'autocomplete', 'autocapitalize', 'inputmode', 'enterkeyhint', 'lang', 'method', 'popover']);

const letters = (v: string) => /[A-Za-z]{2}/.test(v.replace(names, '')) && !v.includes('://');

const tokens = (v: string) => /^\{[^{}]+\}(?: \| \{[^{}]+\})*$/.test(v);

const pattern = (v: string) => /YYYY|MMM|ddd|HH:mm|[MD]\/[MD]/.test(v) && /^[DMYdHhma/:,.\s()-]+$/.test(v);

const wording = (v: string) => letters(v) && !v.startsWith('(') && !pattern(v) && !tokens(v) && (/[A-Za-z]\s+[A-Za-z0-9]|[A-Za-z0-9]\s+[A-Za-z]|^\s|\s$/.test(v) || /^[A-Z][a-z]+[.…!?:]?$/.test(v.trim()) || /^[A-Z]{2,}$/.test(v.trim()));

function bare(text: string, inner: string[] = []): string {
  let out = text;
  while (/\{[^{}]*\}/.test(out)) out = out.replace(/\{([^{}]*)\}/g, (_, e: string) => (inner.push(e), ' '));
  return out;
}

export function hardTexts(source: string, ts: boolean): string[] {
  const found: string[] = [];
  const inner: string[] = [];
  const markup = source.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<code>[^<{]*<\/code>/g, '').replace(/`[^`]*`/g, (q) => (inner.push(q), "''"));
  const plain = bare(markup, inner);
  const scripts = ts ? source : [...[...source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]), ...inner].join('\n');
  const code = scripts
    .replace(/^\s*import\b[^\n]*$/gm, '')
    .replace(/console\.\w+\([^)]*\)/g, '')
    .replace(/\bt\(\s*'[^'\n]*'/g, 't(')
    .replace(/\bt\(\s*`(?:[^`$]|\$\{(?:[^{}]|\{[^{}]*\})*\})*`/g, 't(');
  for (const m of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`((?:[^`$]|\$\{(?:[^{}]|\{[^{}]*\})*\})*)`/g)) {
    const v = (m[1] ?? m[2] ?? m[3]).replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    if (wording(v)) found.push(v);
  }
  if (ts) return found;
  for (const m of plain.matchAll(/>([^<>]+)</g)) if (letters(m[1])) found.push(m[1].trim());
  for (const m of markup.matchAll(/\s([\w:-]+)=(["'])(.*?)\2/g)) {
    const [, attr, , value] = m;
    if (!technical.has(attr) && !/^(?:on|bind:|class:|style:|use:|data-(?!label$))/.test(attr) && (letters(bare(value)) && (wording(bare(value)) || /^(?:title|aria-label|placeholder|label|alt|text|data-label)$/.test(attr)))) found.push(value);
  }
  return found;
}

for (const f of files) {
  test(`${f} has no fixed English texts`, () => {
    const found = hardTexts(readFileSync(new URL(f, root), 'utf8'), f.endsWith('.ts'));
    assert.deepEqual(found.filter((v) => !kept[f]?.includes(v)), []);
  });
}

test('the kept texts are still in their files', () => {
  for (const [f, list] of Object.entries(kept)) {
    const found = hardTexts(readFileSync(new URL(f, root), 'utf8'), f.endsWith('.ts'));
    for (const v of list) assert.ok(found.includes(v), `${f}: ${v}`);
  }
});

test('the check finds fixed texts in markup, attributes and code', () => {
  const svelte = (src: string) => hardTexts(src, false);
  const lib = (src: string) => hardTexts(src, true);
  assert.deepEqual(svelte("<script>toast('Token copied'); x = t('a.b');</script><p>Log out</p><b>{t('x')}</b><i title=\"Close\">arrhub</i><u>{ok ? 'Copied' : t('a')}</u><code>docker restart arrhub</code><p>{n} GB, {m} ms</p>"), ['Token copied', 'Copied', 'Log out', 'Close']);
  assert.deepEqual(lib("const a = item('Add New', 'library', 'add'); const b = { label: 'Queue' };"), ['Add New', 'Queue']);
  assert.deepEqual(lib("const a = { sub: 'import', label: 'Manual Import' }; const b = 'Save changes';"), ['Manual Import', 'Save changes']);
  assert.deepEqual(lib("const a = `Saved ${n} items`; const b = 'Delete 3 files?'; const c = 'Episode 1'; const d = n + ' items'; const e = 'Log out: ' + n;"), ['Saved  items', 'Delete 3 files?', 'Episode 1', ' items', 'Log out: ']);
  assert.deepEqual(svelte(`<Card heading="Old stuff" hint='Read me' kind="info" /><p>save</p><p>{n} items</p><p>OK</p><a aria-label="{n} items" class="btn primary" href="#/x">{t('k')}</a>`), ['save', 'items', 'OK', 'Old stuff', 'Read me', '{n} items']);
  assert.deepEqual(svelte('<p>{`Saved ${n} items`}</p><i title={`Hello ${name}`}></i><b>{ok ? `${n} done` : t(`k.${x}`)}</b>'), ['Saved  items', 'Hello ', ' done']);
  assert.deepEqual(lib("const a = ['MMM D YYYY', 'dddd, D MMMM YYYY', 'ddd M/D', 'h(:mm)a']; const b = 'Mad Max'; const c = 'MMM D YYYY Day';"), ['Mad Max', 'MMM D YYYY Day']);
  assert.deepEqual(lib("import { t } from './i18n.ts';\nconst k = t(`login.fail.${ok ? x : 'other'}` as Key); console.error('arrhub: failed', e); const m = '(prefers-reduced-motion: reduce)'; request('POST', '/api/x'); el.style.width = `${w}px`;"), []);
});
