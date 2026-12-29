import { known, read, write } from './pick.ts';

const keyOf = (table: string) => `arrhub.fields.${table}`;

export function storedFields(table: string, all: string[], hidden: string[] = []): string[] {
  const list = known(all, read(keyOf(table)), all.filter((k) => !hidden.includes(k)));
  return all.filter((k) => list.includes(k));
}

export function keepFields(table: string, value: string[]): string[] {
  write(keyOf(table), value);
  return value;
}
