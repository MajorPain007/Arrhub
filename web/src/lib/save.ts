import { ApiError, errorMessage } from './api.ts';
import { downloadName } from './system.ts';

export async function saveFile(path: string, fallback: string): Promise<void> {
  const res = await fetch(path, { headers: { 'X-Arrhub': '1' }, credentials: 'same-origin' });
  if (!res.ok) {
    const type = res.headers.get('Content-Type');
    throw new ApiError(res.status, errorMessage(res.status, res.statusText, type, await res.text()));
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName(res.headers.get('Content-Disposition'), fallback);
  a.click();
  URL.revokeObjectURL(url);
}
