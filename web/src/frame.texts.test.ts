import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = [
  'pages/ArrSettings.svelte',
  'components/ProviderArea.svelte',
  'components/ConfigArea.svelte',
  'components/RecordArea.svelte',
  'components/QualityProfiles.svelte',
  'components/QualityDefinitions.svelte',
  'components/CustomFormats.svelte',
  'components/AutoTagging.svelte',
  'components/NamingTokens.svelte',
  'components/SchemaForm.svelte',
  'components/AdvancedToggle.svelte',
  'components/SystemInfo.svelte',
  'components/Tasks.svelte',
  'components/Backups.svelte',
  'components/Updates.svelte',
  'lib/records.ts',
  'lib/config.ts',
  'lib/fieldinfo.ts',
  'lib/providers.ts',
  'lib/importlist.ts',
  'lib/qualityprofile.ts',
  'lib/customformat.ts',
  'lib/naming.ts',
  'lib/system.ts',
  'lib/autotag.ts',
  'Shell.svelte',
  'components/Header.svelte',
  'components/Sidebar.svelte',
  'components/BottomNav.svelte',
  'components/AppStrip.svelte',
  'components/Toolbar.svelte',
  'components/PageTabs.svelte',
  'components/Dialog.svelte',
  'components/ConfirmDialog.svelte',
  'components/Toasts.svelte',
  'components/Empty.svelte',
  'components/Notice.svelte',
  'components/Loading.svelte',
  'components/TokenDialog.svelte',
  'components/PasswordDialog.svelte',
  'components/CreateLogin.svelte',
  'components/OidcForm.svelte',
  'components/Guard.svelte',
  'pages/Login.svelte',
  'lib/menu.ts',
  'lib/settings.ts',
  'lib/auth.ts',
  'pages/Dashboard.svelte',
  'pages/Activity.svelte',
  'pages/ActivityHistory.svelte',
  'pages/Calendar.svelte',
  'pages/Logs.svelte',
  'pages/Diagnostics.svelte',
  'pages/Instances.svelte',
  'pages/Settings.svelte',
  'pages/Setup.svelte',
  'components/ActivityBadge.svelte',
  'components/QueueCount.svelte',
  'components/Progress.svelte',
  'components/Skeleton.svelte',
  'components/Poster.svelte',
  'components/LogView.svelte',
  'components/Blocklist.svelte',
  'components/InstanceDialog.svelte',
  'components/SearchBox.svelte',
  'components/FieldPicker.svelte',
  'lib/activity.ts',
  'lib/blocklist.ts',
  'lib/calendar.ts',
  'lib/ics.ts',
  'lib/health.ts',
  'lib/overview.ts',
  'lib/queue.svelte.ts',
  'lib/search.ts',
  'lib/api.ts',
  'pages/Library.svelte',
  'pages/Detail.svelte',
  'pages/Add.svelte',
  'pages/Collections.svelte',
  'pages/Discover.svelte',
  'pages/Wanted.svelte',
  'pages/ManualImport.svelte',
  'pages/LibraryImport.svelte',
  'components/AddDialog.svelte',
  'components/BulkRenameDialog.svelte',
  'components/EpisodeDialog.svelte',
  'components/FilesDialog.svelte',
  'components/HistoryDialog.svelte',
  'components/ImportDialog.svelte',
  'components/MonitoringDialog.svelte',
  'components/ParseDialog.svelte',
  'components/RenameDialog.svelte',
  'components/ResultList.svelte',
  'components/ScoreCell.svelte',
  'components/SearchDialog.svelte',
  'components/SearchPills.svelte',
  'components/StatusBar.svelte',
  'lib/add.ts',
  'lib/collections.ts',
  'lib/columns.ts',
  'lib/detail.ts',
  'lib/discover.ts',
  'lib/epcolumns.ts',
  'lib/facts.ts',
  'lib/files.ts',
  'lib/filters.ts',
  'lib/libimport.ts',
  'lib/library.ts',
  'lib/manualimport.ts',
  'lib/parse.ts',
  'lib/releases.ts',
  'lib/searches.ts',
  'lib/searches.svelte.ts',
  'lib/wanted.ts',
  'lib/status.ts',
];

const names = /\b(?:arrhub|OIDC|API|URL|HTTPS?|ID|Escape|Enter|GET|POST|PUT|DELETE|KB|MB|GB|TB|ms|min|NFD|RT|Trakt|Freeleech|Halfleech|Internal|Scene|Nuked|px)\b/g;

const technical = new Set(['class', 'style', 'href', 'src', 'type', 'id', 'name', 'for', 'role', 'rel', 'target', 'autocomplete', 'autocapitalize', 'inputmode', 'enterkeyhint', 'lang', 'method', 'popover']);

const letters = (v: string) => /[A-Za-z]{2}/.test(v.replace(names, '')) && !v.includes('://');

const pattern = (v: string) => /YYYY|MMM|ddd|HH:mm|[MD]\/[MD]/.test(v) && /^[DMYdHhma/:,.\s()-]+$/.test(v);

const wording = (v: string) => letters(v) && !v.startsWith('(') && !pattern(v) && (/[A-Za-z]\s+[A-Za-z0-9]|[A-Za-z0-9]\s+[A-Za-z]|^\s|\s$/.test(v) || /^[A-Z][a-z]+[.…!?:]?$/.test(v.trim()) || /^[A-Z]{2,}$/.test(v.trim()));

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
    .replace(/\bt\(\s*`(?:[^`$]|\$\{[^}]*\})*`/g, 't(');
  for (const m of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`((?:[^`$]|\$\{[^}]*\})*)`/g)) {
    const v = (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, '');
    if (wording(v)) found.push(v);
  }
  if (ts) return found;
  for (const m of plain.matchAll(/>([^<>]+)</g)) if (letters(m[1])) found.push(m[1].trim());
  for (const m of markup.matchAll(/\s([\w:-]+)=(["'])(.*?)\2/g)) {
    const [, attr, , value] = m;
    if (!technical.has(attr) && !/^(?:on|bind:|class:|style:|use:|data-)/.test(attr) && (letters(bare(value)) && (wording(bare(value)) || /^(?:title|aria-label|placeholder|label|alt|text)$/.test(attr)))) found.push(value);
  }
  return found;
}

for (const f of files) {
  test(`${f} has no fixed English texts`, () => {
    assert.deepEqual(hardTexts(readFileSync(new URL(f, import.meta.url), 'utf8'), f.endsWith('.ts')), []);
  });
}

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
