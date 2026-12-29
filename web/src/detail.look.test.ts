import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const detail = readFileSync(new URL('./pages/Detail.svelte', import.meta.url), 'utf8');
const style = detail.slice(detail.indexOf('<style'));
const rule = (selector: string) => style.match(new RegExp(`${selector.replace(/[.]/g, '\\.')}[^{]*\\{[^}]*\\}`))?.[0] ?? '';
