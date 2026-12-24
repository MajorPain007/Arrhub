import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, errorMessage, failuresOf, messageOf, onFailure, onUnauthorized, request } from './api.ts';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let reply: () => Promise<Response>;

beforeEach(() => {
  calls = [];
  onUnauthorized(() => {});
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply();
  }) as typeof fetch;
});

function headers(c: Call): Headers {
  return new Headers(c.init.headers);
}

test('errorMessage uses the error field of a JSON answer', () => {
  assert.equal(errorMessage(400, 'Bad Request', 'application/json', '{"error":"name is missing"}'), 'name is missing');
});

test('errorMessage uses the message field of Sonarr and Radarr', () => {
  assert.equal(errorMessage(500, 'Internal Server Error', 'application/json', '{"message":"Download client unavailable"}'), 'Download client unavailable');
});

test('errorMessage lists the messages of the list form of Sonarr and Radarr with their field', () => {
  const body = '[{"propertyName":"Path","errorMessage":"Path is already configured","severity":"error"},{"errorMessage":"Second problem"},{"propertyName":"X"}]';
  assert.equal(errorMessage(400, 'Bad Request', 'application/json; charset=utf-8', body), 'Path: Path is already configured; Second problem');
  assert.equal(errorMessage(400, 'Bad Request', 'application/json', '[{"errorMessage":"Only one"}]'), 'Only one');
  assert.equal(errorMessage(400, 'Bad Request', 'application/json', '[]'), 'HTTP 400 Bad Request');
  assert.equal(errorMessage(400, 'Bad Request', 'application/json', '[null,{"propertyName":"X"}]'), 'HTTP 400 Bad Request');
});

test('errorMessage uses plain text answers of the Go mux', () => {
  assert.equal(errorMessage(404, 'Not Found', 'text/plain; charset=utf-8', '404 page not found\n'), '404 page not found');
  assert.equal(errorMessage(405, 'Method Not Allowed', 'text/plain; charset=utf-8', 'Method Not Allowed\n'), 'Method Not Allowed');
});

test('errorMessage falls back to the status for HTML, empty or broken JSON answers', () => {
  assert.equal(errorMessage(502, 'Bad Gateway', 'text/html', '<html><body>bad</body></html>'), 'HTTP 502 Bad Gateway');
  assert.equal(errorMessage(500, 'Internal Server Error', null, ''), 'HTTP 500 Internal Server Error');
  assert.equal(errorMessage(500, 'Internal Server Error', 'application/json', '{broken'), 'HTTP 500 Internal Server Error');
  assert.equal(errorMessage(500, 'Internal Server Error', 'application/json', '{"error":42}'), 'HTTP 500 Internal Server Error');
});

test('errorMessage shortens a very long list of messages', () => {
  const body = JSON.stringify([{ errorMessage: 'y'.repeat(1000) }]);
  assert.equal(errorMessage(400, 'Bad Request', 'application/json', body).length, 200);
});

test('errorMessage shortens very long text answers', () => {
  const msg = errorMessage(500, 'Internal Server Error', 'text/plain', 'x'.repeat(1000));
  assert.ok(msg.length <= 201, `length ${msg.length}`);
});

test('request sends X-Arrhub: 1 on every method', async () => {
  reply = async () => new Response(null, { status: 204 });
  for (const m of ['GET', 'POST', 'PUT', 'DELETE']) await request(m, '/api/instances');
  assert.equal(calls.length, 4);
  for (const c of calls) assert.equal(headers(c).get('X-Arrhub'), '1');
});

test('request sends a JSON body and returns the parsed JSON answer', async () => {
  reply = async () => Response.json([{ id: 'sonarr' }]);
  const out = await request<{ id: string }[]>('POST', '/api/instances', { id: 'sonarr' });
  assert.deepEqual(out, [{ id: 'sonarr' }]);
  assert.equal(calls[0].url, '/api/instances');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, '{"id":"sonarr"}');
  assert.equal(headers(calls[0]).get('Content-Type'), 'application/json');
});

test('request without body sends no body and returns undefined on 204', async () => {
  reply = async () => new Response(null, { status: 204 });
  assert.equal(await request('POST', '/api/auth/logout'), undefined);
  assert.equal(calls[0].init.body, undefined);
});

test('request throws ApiError with status and the JSON error message', async () => {
  reply = async () => Response.json({ error: 'wrong username or password' }, { status: 401 });
  await assert.rejects(request('POST', '/api/auth/login', {}), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 401);
    assert.equal(e.message, 'wrong username or password');
    return true;
  });
});

test('request throws ApiError with the plain text of the Go mux', async () => {
  reply = async () => new Response('404 page not found\n', { status: 404, statusText: 'Not Found', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  await assert.rejects(request('GET', '/api/nothing'), { name: 'ApiError', status: 404, message: '404 page not found' });
});

test('request reports an unreachable server as ApiError with status 0', async () => {
  reply = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(request('GET', '/api/instances'), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 0);
    assert.match(e.message, /not reachable/);
    return true;
  });
});

test('a 401 outside /api/auth/ calls the unauthorized handler', async () => {
  let n = 0;
  onUnauthorized(() => { n++; });
  reply = async () => Response.json({ error: 'login required' }, { status: 401 });
  await assert.rejects(request('GET', '/api/instances'));
  assert.equal(n, 1);
  await assert.rejects(request('POST', '/api/auth/login', {}));
  assert.equal(n, 1);
  reply = async () => Response.json({ error: 'bad' }, { status: 403 });
  await assert.rejects(request('GET', '/api/instances'));
  assert.equal(n, 1);
});

test('a 401 from an app behind /api/i/ is not a lost login', async () => {
  let n = 0;
  onUnauthorized(() => { n++; });
  reply = async () => Response.json({ error: 'wrong api key' }, { status: 401 });
  await assert.rejects(request('GET', '/api/i/sonarr/api/v3/series'), { name: 'ApiError', status: 401 });
  assert.equal(n, 0);
  await assert.rejects(request('GET', '/api/calendar'));
  assert.equal(n, 1);
});

test('messageOf reads errors and other thrown values', () => {
  assert.equal(messageOf(new ApiError(400, 'bad input')), 'bad input');
  assert.equal(messageOf('plain'), 'plain');
});

test('request passes the abort signal on to fetch', async () => {
  reply = async () => new Response(null, { status: 204 });
  const controller = new AbortController();
  await request('GET', '/api/i/s/api/v3/release?movieId=1', undefined, controller.signal);
  assert.equal(calls[0].init.signal, controller.signal);
});

test('request without a signal sends none to fetch', async () => {
  reply = async () => new Response(null, { status: 204 });
  await request('GET', '/api/instances');
  assert.equal(calls[0].init.signal ?? undefined, undefined);
});

test('an aborted request rethrows the AbortError instead of an ApiError', async () => {
  const controller = new AbortController();
  reply = async () => {
    controller.abort();
    throw new DOMException('The operation was aborted.', 'AbortError');
  };
  await assert.rejects(request('GET', '/api/i/s/api/v3/release?movieId=1', undefined, controller.signal), (e: unknown) => {
    assert.ok(!(e instanceof ApiError));
    assert.equal((e as Error).name, 'AbortError');
    return true;
  });
});

test('a network error with an unaborted signal is still an ApiError with status 0', async () => {
  const controller = new AbortController();
  reply = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(request('GET', '/api/instances', undefined, controller.signal), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 0);
    assert.match(e.message, /arrhub is not reachable/);
    return true;
  });
});

test('an array answer of the app is kept as failures for the form, anything else gives none', () => {
  const body = '[{"propertyName":"Host","errorMessage":"must not be empty","isWarning":false}]';
  assert.deepEqual(failuresOf('application/json', body), [{ propertyName: 'Host', errorMessage: 'must not be empty', isWarning: false }]);
  assert.deepEqual(failuresOf('application/json', '{"error":"x"}'), []);
  assert.deepEqual(failuresOf('application/json', 'not json'), []);
  assert.deepEqual(failuresOf('text/plain', body), []);
  assert.deepEqual(failuresOf(null, body), []);
});

test('a form body is sent as it is without a JSON content type', async () => {
  reply = async () => new Response(null, { status: 204 });
  const form = new FormData();
  form.append('file', new Blob(['x']), 'b.zip');
  await request('POST', '/api/i/s/api/v3/system/backup/restore/upload', form);
  assert.equal(calls[0].init.body, form);
  assert.equal(headers(calls[0]).get('Content-Type'), null);
  assert.equal(headers(calls[0]).get('X-Arrhub'), '1');
});

test('every failed request reaches the failure handler with method, path and status', async () => {
  const seen: string[] = [];
  onFailure((method, path, status, message) => seen.push(`${method} ${path} ${status} ${message}`));
  reply = async () => Response.json({ error: 'server broke' }, { status: 500 });
  await assert.rejects(request('GET', '/api/overview?x=1'));
  reply = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(request('POST', '/api/instances', {}));
  reply = async () => Response.json({ error: 'name is missing' }, { status: 400 });
  await assert.rejects(request('PUT', '/api/instances/a', {}));
  const controller = new AbortController();
  controller.abort();
  reply = async () => { throw new DOMException('aborted', 'AbortError'); };
  await assert.rejects(request('GET', '/api/calendar', undefined, controller.signal));
  reply = async () => Response.json({});
  await request('GET', '/api/instances');
  onFailure(() => {});
  assert.deepEqual(seen, ['GET /api/overview?x=1 500 server broke', 'POST /api/instances 0 Failed to fetch', 'PUT /api/instances/a 400 name is missing']);
});

test('a web page with status 200 is an error, not data', async () => {
  reply = async () => new Response('<!doctype html><title>Login</title>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  await assert.rejects(request('GET', '/api/overview/layout'), (e: ApiError) => e instanceof ApiError && e.status === 200 && /web page/.test(e.message));
});
