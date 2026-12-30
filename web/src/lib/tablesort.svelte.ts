import { read, write } from './pick.ts';

type Order = { key: string; ascending: boolean };

function stored(raw: string | null, start: Order): Order {
  try {
    const order = JSON.parse(raw ?? 'null');
    if (typeof order?.key === 'string' && typeof order.ascending === 'boolean') return order;
  } catch {}
  return start;
}

export function tableSort(table: string, start: Order, changed: () => void = () => {}) {
  const name = `arrhub.sort.${table}`;
  let order = $state(stored(read(name), start));
  return {
    get sort() {
      return order.key;
    },
    get ascending() {
      return order.ascending;
    },
    onsort(key: string) {
      order = { key, ascending: key !== order.key || !order.ascending };
      write(name, order);
      changed();
    },
  };
}
