export type Visibility = {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
};

export function poll(load: () => Promise<unknown>, ms: number, doc: Visibility = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  const visible = () => !stopped && doc.visibilityState === 'visible';

  async function run() {
    timer = undefined;
    if (running || !visible()) return;
    running = true;
    await load().catch(() => {});
    running = false;
    if (visible() && timer === undefined) timer = setTimeout(run, ms);
  }

  function change() {
    clearTimeout(timer);
    timer = undefined;
    void run();
  }

  doc.addEventListener('visibilitychange', change);
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    doc.removeEventListener('visibilitychange', change);
  };
}
