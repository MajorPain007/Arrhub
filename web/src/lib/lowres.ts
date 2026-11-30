const wide = 24;
const high = 14;

export function paint(e: Event) {
  const img = e.currentTarget;
  if (!(img instanceof HTMLImageElement)) return;
  const canvas = img.nextElementSibling;
  if (!(canvas instanceof HTMLCanvasElement)) return;
  canvas.width = wide;
  canvas.height = high;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, wide, high);
  canvas.classList.add('ready');
}
