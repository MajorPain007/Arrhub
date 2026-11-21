export type Access = 'public' | 'session' | 'read' | 'full';

type Ref = { $ref?: string };

export type Schema = Ref & {
  type?: string;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  enum?: string[];
  format?: string;
  description?: string;
  example?: unknown;
};

type Param = Ref & { name: string; in: string; required?: boolean; description?: string; schema?: Schema; example?: unknown };
type Media = { schema?: Schema; example?: unknown };
type Answer = Ref & { description: string; content?: Record<string, Media> };

type RawOperation = {
  tags: string[];
  summary: string;
  description?: string;
  'x-arrhub-access': Access;
  parameters?: Param[];
  requestBody?: { content: Record<string, Media> };
  responses: Record<string, Answer>;
};

export type Spec = {
  info: { title: string; version: string; description: string };
  tags: { name: string; description: string }[];
  paths: Record<string, Record<string, RawOperation>>;
  components: { schemas: Record<string, Schema>; parameters: Record<string, Param>; responses: Record<string, Answer> };
};

export type Field = { name: string; type: string; required: boolean; description: string };

export type Operation = {
  method: string;
  path: string;
  summary: string;
  description: string;
  access: Access;
  params: { name: string; in: string; type: string; description: string }[];
  body: Field[] | null;
  answers: { status: string; description: string; type: string }[];
  result: Field[];
  curl: string;
};

export type Group = { name: string; description: string; operations: Operation[] };

export const accessHints: Record<Access, string> = {
  public: 'No login needed.',
  session: 'Web interface only (session cookie); API tokens get 403.',
  read: 'Session, read token or full token.',
  full: 'Session or full token; read tokens get 403.',
};

function deref<T extends Ref>(spec: Spec, x: T): T {
  const [, kind, name] = x.$ref?.match(/^#\/components\/(\w+)\/(.+)$/) ?? [];
  if (!kind) return x;
  return (spec.components as unknown as Record<string, Record<string, T>>)[kind][name];
}

export function typeOf(s: Schema | undefined): string {
  if (!s) return '';
  if (s.$ref) return s.$ref.split('/').pop() ?? '';
  if (s.type === 'array') return `${typeOf(s.items)}[]`;
  if (s.enum) return s.enum.join(' | ');
  return s.format ? `${s.type} (${s.format})` : (s.type ?? '');
}

export function fields(spec: Spec, s: Schema | undefined): Field[] {
  if (!s) return [];
  const t = deref(spec, s.type === 'array' && s.items ? s.items : s);
  const req = t.required ?? [];
  return Object.entries(t.properties ?? {}).map(([name, p]) => ({ name, type: typeOf(p), required: req.includes(name), description: p.description ?? '' }));
}

function json(content: Record<string, Media> | undefined): Media | undefined {
  return content?.['application/json'];
}

function example(spec: Spec, m: Media | undefined): unknown {
  return m?.example ?? (m?.schema ? deref(spec, m.schema).example : undefined);
}

export function curl(method: string, path: string, access: Access, body: unknown, origin: string): string {
  const lines = [`curl${method === 'get' ? '' : ` -X ${method.toUpperCase()}`}`];
  if (access === 'read' || access === 'full') lines.push('-H "Authorization: Bearer $ARRHUB_TOKEN"');
  if (access === 'session') lines.push('-b "arrhub_session=$ARRHUB_SESSION"');
  if ((access === 'session' || access === 'public') && method !== 'get') lines.push('-H "X-Arrhub: 1"');
  if (body !== undefined) lines.push('-H "Content-Type: application/json"', `-d '${JSON.stringify(body).replaceAll("'", "'\\''")}'`);
  lines.push(`"${origin}${path}"`);
  return lines.join(' \\\n  ');
}

function operation(spec: Spec, method: string, path: string, op: RawOperation, origin: string): Operation {
  const params = (op.parameters ?? []).map((p) => deref(spec, p));
  let target = path;
  for (const p of params) if (p.in === 'path') target = target.replace(`{${p.name}}`, String(p.example ?? `<${p.name}>`));
  const body = json(op.requestBody?.content);
  const answers = Object.entries(op.responses).map(([status, a]) => {
    const r = deref(spec, a);
    return { status, description: r.description, type: typeOf(json(r.content)?.schema) };
  });
  const ok = Object.entries(op.responses).find(([status]) => status.startsWith('2'));
  return {
    method,
    path,
    summary: op.summary,
    description: op.description ?? '',
    access: op['x-arrhub-access'],
    params: params.map((p) => ({ name: p.name, in: p.in, type: typeOf(p.schema), description: p.description ?? '' })),
    body: body ? fields(spec, body.schema) : null,
    answers,
    result: ok ? fields(spec, json(deref(spec, ok[1]).content)?.schema) : [],
    curl: curl(method, target, op['x-arrhub-access'], example(spec, body), origin),
  };
}

export function groups(spec: Spec, origin: string): Group[] {
  const ops = Object.entries(spec.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ tag: op.tags[0], op: operation(spec, method, path, op, origin) })));
  return spec.tags.map((t) => ({ name: t.name, description: t.description, operations: ops.filter((o) => o.tag === t.name).map((o) => o.op) })).filter((g) => g.operations.length > 0);
}

export function types(spec: Spec): { name: string; description: string; fields: Field[] }[] {
  return Object.entries(spec.components.schemas)
    .filter(([, s]) => s.properties)
    .map(([name, s]) => ({ name, description: s.description ?? '', fields: fields(spec, s) }));
}
