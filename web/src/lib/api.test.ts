import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, messageOf, onUnauthorized, request } from './api.ts';
import { useLang } from './i18n.ts';

let calls: { url: string; init: RequestInit }[] = [];
let reply: () => Promise<Response>;

beforeEach(() => {
  calls = [];
  useLang('en');
  onUnauthorized(() => {});
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply();
  }) as typeof fetch;
});

const sent = (i: number) => new Headers(calls[i].init.headers);

test('every request carries the X-Arrhub header, only one with a body a content type', async () => {
  reply = async () => new Response(null, { status: 204 });
  for (const m of ['GET', 'POST', 'PUT', 'DELETE']) assert.equal(await request(m, '/api/instances'), undefined);
  for (let i = 0; i < 4; i++) {
    assert.equal(sent(i).get('X-Arrhub'), '1');
    assert.equal(sent(i).get('Content-Type'), null);
    assert.equal(calls[i].init.body, undefined);
  }
});

test('a JSON body is sent and the JSON answer comes back', async () => {
  reply = async () => Response.json({ id: 'sonarr' });
  assert.deepEqual(await request('POST', '/api/instances', { id: 'sonarr' }), { id: 'sonarr' });
  assert.equal(calls[0].init.body, '{"id":"sonarr"}');
  assert.equal(sent(0).get('Content-Type'), 'application/json');
});

test('an error keeps status, message, code and values', async () => {
  reply = async () => Response.json({ error: 'server text', code: 'too_many', args: { seconds: '7' } }, { status: 429 });
  await assert.rejects(request('POST', '/api/auth/login', {}), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 429);
    assert.equal(e.message, 'server text');
    assert.equal(messageOf(e), 'Too many attempts, try again in 7 s.');
    useLang('de');
    assert.equal(messageOf(e), 'Zu viele Versuche, versuche es in 7 s erneut.');
    return true;
  });
});

test('an error without a known code shows the text of the server, without JSON the status', async () => {
  reply = async () => Response.json({ error: 'name is missing', code: 'nobody_knows' }, { status: 400 });
  await assert.rejects(request('POST', '/api/instances', {}), (e) => messageOf(e) === 'name is missing');
  reply = async () => new Response('<html>', { status: 502, statusText: 'Bad Gateway', headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(request('GET', '/api/instances'), (e) => messageOf(e) === 'HTTP 502 Bad Gateway');
  reply = async () => new Response('{broken', { status: 500, headers: { 'Content-Type': 'application/json' } });
  await assert.rejects(request('GET', '/api/instances'), (e) => messageOf(e) === 'HTTP 500');
});

test('a server out of reach and a web page instead of data are errors', async () => {
  reply = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(request('GET', '/api/instances'), { status: 0, message: 'arrhub is not reachable: Failed to fetch' });
  reply = async () => new Response('<title>Login</title>', { headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(request('GET', '/api/instances'), { status: 200, message: /web page/ });
});

test('only a 401 outside the login itself means a lost session', async () => {
  let lost = 0;
  onUnauthorized(() => lost++);
  reply = async () => Response.json({ error: 'x' }, { status: 401 });
  await assert.rejects(request('POST', '/api/auth/login', {}));
  assert.equal(lost, 0);
  await assert.rejects(request('GET', '/api/instances'));
  assert.equal(lost, 1);
  reply = async () => Response.json({ error: 'x' }, { status: 403 });
  await assert.rejects(request('GET', '/api/instances'));
  assert.equal(lost, 1);
});
