import { rangeBetween } from './detail.ts';

export function picker<T>(): (selected: T[], shown: T[], id: T, shift: boolean) => T[] {
  let last: T | undefined;
  return (selected, shown, id, shift) => {
    const range = shift && last !== undefined ? rangeBetween(shown, last, id) : [id];
    last = id;
    const rest = selected.filter((x) => !range.includes(x));
    return selected.includes(id) ? rest : [...rest, ...range];
  };
}
