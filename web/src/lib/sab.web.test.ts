import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearServerCounters, sabLoginNeeded, sabWeb } from './sab.ts';

type Answer = { type?: string; status?: number; body?: string };

function fake(answers: Record<string, Answer>) {
  const seen: { url: string; redirect?: string; header?: string }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, redirect: init.redirect, header: (init.headers as Record<string, string>)['X-Arrhub'] });
    const a = Object.entries(answers).find(([k]) => url.includes(k))?.[1] ?? {};
    const status = a.status ?? 200;
    return { type: a.type ?? 'basic', ok: status < 400, status, statusText: '', headers: new Headers({ 'Content-Type': 'text/html' }), text: async () => a.body ?? '' } as unknown as Response;
  }) as typeof fetch;
  return seen;
}

test('a SABnzbd web page is read through the proxy without following redirects', async () => {
  const seen = fake({ 'config/rss/': { body: '<html>' } });
  assert.equal(await sabWeb('sab', 'config/rss/', [['feed', 'A B']]), '<html>');
  assert.deepEqual(seen, [{ url: '/api/i/sab/config/rss/?feed=A+B', redirect: 'manual', header: '1' }]);
});

test('a redirect of a web page means SABnzbd asks for its own login', async () => {
  fake({ 'config/rss/': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(sabWeb('sab', 'config/rss/'), { message: sabLoginNeeded });
});

test('reset counters checks the access first and takes the redirect after the action as done', async () => {
  const seen = fake({ 'config/?': { body: 'ok' }, clrServer: { type: 'opaqueredirect', status: 0 } });
  await clearServerCounters('sab', 'News');
  assert.deepEqual(seen.map((s) => s.url), ['/api/i/sab/config/?', '/api/i/sab/config/server/clrServer?server=News']);
});

test('reset counters reports the login of SABnzbd and does not send the action', async () => {
  const seen = fake({ 'config/?': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(clearServerCounters('sab', 'News'), { message: sabLoginNeeded });
  assert.equal(seen.length, 1);
});
