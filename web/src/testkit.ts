import { readFileSync } from 'node:fs';

export const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
export const markupOf = (s: string) => s.slice(0, s.indexOf('<style'));
export const styleOf = (s: string) => s.slice(s.indexOf('>', s.indexOf('<style')) + 1);

export function bodyAfter(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

export function rules(text: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const re = /([^{};]+)\{/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const selector = m[1].trim();
    if (!selector.startsWith('@')) out.push({ selector, body: bodyAfter(text, m.index + m[0].length - 1) });
  }
  return out;
}

export function mediaBlocks(css: string): { query: string; css: string }[] {
  const out: { query: string; css: string }[] = [];
  const re = /@media([^{]*)\{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) out.push({ query: m[1].trim(), css: bodyAfter(css, m.index + m[0].length - 1) });
  return out;
}

export function withoutMedia(css: string): string {
  let out = css;
  for (const b of mediaBlocks(css)) out = out.replace(`@media ${b.query} {${b.css}}`, '');
  return out;
}

export const isPhone = (q: string) => /max-width\s*:\s*768px/.test(q);

export function desktopRules(css: string): { selector: string; body: string }[] {
  const base = rules(withoutMedia(css));
  const extra = mediaBlocks(css).filter((b) => !isPhone(b.query)).flatMap((b) => rules(b.css));
  return [...base, ...extra];
}

export function phoneRules(css: string): { selector: string; body: string }[] {
  return mediaBlocks(css).filter((b) => isPhone(b.query)).flatMap((b) => rules(b.css));
}

