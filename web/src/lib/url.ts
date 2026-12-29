export function safeLink(url: string): string | null {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export function linkParts(text: string): [string, string, string] {
  const m = /^(.*)\[([^\]]+)\]\([^)]*\)(.*)$/s.exec(text);
  return m ? [m[1], m[2], m[3]] : [text, '', ''];
}
