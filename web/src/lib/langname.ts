export function endonym(code: string): string {
  const tag = code.replace('_', '-');
  const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? code;
  return name[0].toLocaleUpperCase(tag) + name.slice(1);
}
