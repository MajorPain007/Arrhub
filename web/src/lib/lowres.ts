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

let scratch: HTMLCanvasElement | undefined;

export function pixels(img: HTMLImageElement, w: number, h: number): Uint8ClampedArray {
  scratch ??= document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const g = scratch.getContext('2d', { willReadFrequently: true });
  if (!g) return new Uint8ClampedArray(0);
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}
