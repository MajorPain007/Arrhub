export function burstGate(gap: number): (now: number) => boolean {
  let last = -Infinity;
  return (now) => {
    if (now - last < gap) return false;
    last = now;
    return true;
  };
}
