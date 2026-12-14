import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accessHints, curl, fields, groups, typeOf, types, type Spec } from './openapi.ts';

const spec: Spec = JSON.parse(readFileSync(new URL('../../../internal/api/openapi.json', import.meta.url), 'utf8'));
const origin = 'https://arrhub.example.com';

function refs(x: unknown): string[] {
  if (Array.isArray(x)) return x.flatMap(refs);
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => (k === '$ref' ? [String(v)] : refs(v)));
  return [];
}

test('every reference in the description points to an existing component', () => {
  for (const r of refs(spec)) {
    const [, kind, name] = r.match(/^#\/components\/(\w+)\/(.+)$/) ?? [];
    assert.ok((spec.components as Record<string, Record<string, unknown>>)[kind]?.[name], `${r} does not exist`);
  }
});

test('every operation has a known tag, a summary and a known access level', () => {
  const tags = spec.tags.map((t) => t.name);
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      assert.ok(tags.includes(op.tags[0]), `${method} ${path}: tag ${op.tags[0]}`);
      assert.ok(op.summary, `${method} ${path}: summary`);
      assert.ok(op['x-arrhub-access'] in accessHints(), `${method} ${path}: access ${op['x-arrhub-access']}`);
    }
  }
});

test('groups list every operation once, in the order of the tags', () => {
  const all = Object.values(spec.paths).reduce((n, item) => n + Object.keys(item).length, 0);
  const g = groups(spec, origin);
  assert.equal(g.flatMap((x) => x.operations).length, all);
  assert.deepEqual(
    g.map((x) => x.name),
    spec.tags.map((t) => t.name),
  );
});

test('the proxy example uses the parameter examples and a bearer token', () => {
  const op = groups(spec, origin)
    .flatMap((g) => g.operations)
    .find((o) => o.method === 'get' && o.path === '/api/i/{id}/{path}');
  assert.ok(op);
  assert.equal(op.curl, `curl \\\n  -H "Authorization: Bearer $ARRHUB_TOKEN" \\\n  "${origin}/api/i/sonarr/api/v3/queue"`);
  assert.deepEqual(
    op.params.map((p) => p.name),
    ['id', 'path'],
  );
});

test('curl shows the authentication each access level needs', () => {
  assert.equal(curl('get', '/healthz', 'public', undefined, origin), `curl \\\n  "${origin}/healthz"`);
  assert.match(curl('get', '/api/diag', 'read', undefined, origin), /Authorization: Bearer/);
  const s = curl('post', '/api/tokens', 'session', { name: 'ha', scope: 'read' }, origin);
  assert.match(s, /^curl -X POST/);
  assert.match(s, /-b "arrhub_session=\$ARRHUB_SESSION"/);
  assert.match(s, /-H "X-Arrhub: 1"/);
  assert.match(s, /-d '\{"name":"ha","scope":"read"\}'/);
  assert.doesNotMatch(s, /Bearer/);
  assert.doesNotMatch(curl('get', '/api/tokens', 'session', undefined, origin), /X-Arrhub/);
  assert.match(curl('post', '/api/auth/login', 'public', { username: 'a', password: 'b' }, origin), /-H "X-Arrhub: 1"/);
  assert.doesNotMatch(curl('post', '/api/i/sonarr/api/v3/command', 'full', {}, origin), /X-Arrhub/);
});

test('single quotes in a body example are escaped for the shell', () => {
  assert.match(curl('put', '/x', 'full', { name: "it's" }, origin), /-d '\{"name":"it'\\''s"\}'/);
});

test('request bodies use their example and list their fields', () => {
  const op = groups(spec, origin)
    .flatMap((g) => g.operations)
    .find((o) => o.method === 'post' && o.path === '/api/tokens');
  assert.ok(op?.body);
  assert.deepEqual(
    op.body.map((f) => [f.name, f.required]),
    [
      ['name', true],
      ['scope', true],
    ],
  );
  assert.match(op.curl, /home-assistant/);
});

test('answers show the fields of the success schema, also inside arrays', () => {
  const ops = groups(spec, origin).flatMap((g) => g.operations);
  const diag = ops.find((o) => o.path === '/api/diag');
  assert.equal(diag?.result.find((f) => f.name === 'locks')?.type, 'Lock[]');
  const list = ops.find((o) => o.method === 'get' && o.path === '/api/instances');
  assert.ok(list?.result.some((f) => f.name === 'locked'));
  assert.equal(list?.answers.find((a) => a.status === '200')?.type, 'Instance[]');
  assert.equal(list?.answers.find((a) => a.status === '401')?.type, 'Error');
});

test('type names cover references, arrays, enums and formats', () => {
  assert.equal(typeOf({ $ref: '#/components/schemas/Lock' }), 'Lock');
  assert.equal(typeOf({ type: 'array', items: { type: 'string' } }), 'string[]');
  assert.equal(typeOf({ type: 'string', enum: ['read', 'full'] }), 'read | full');
  assert.equal(typeOf({ type: 'string', format: 'date-time' }), 'string (date-time)');
  assert.equal(typeOf(undefined), '');
});

test('types list the component schemas with properties', () => {
  const t = types(spec);
  assert.ok(t.some((x) => x.name === 'Lock' && x.fields.some((f) => f.name === 'seconds')));
  assert.deepEqual(fields(spec, undefined), []);
});

test('every response component is used', () => {
  const used = new Set(refs(spec.paths));
  for (const name of Object.keys(spec.components.responses)) assert.ok(used.has(`#/components/responses/${name}`), `${name} is not used`);
});

test('proxy operations name the rejections and failures of arrhub', () => {
  const proxy = groups(spec, origin).find((g) => g.name === 'Proxy');
  assert.ok(proxy);
  for (const op of proxy.operations) {
    const answer = (status: string) => op.answers.find((a) => a.status === status)?.description ?? '';
    assert.match(answer('400'), /before the instance/, `${op.method} ${op.path} 400`);
    assert.match(answer('403'), /API key/, `${op.method} ${op.path} 403`);
    assert.match(answer('502'), /current host settings/, `${op.method} ${op.path} 502`);
  }
});
