import { ApiError, errorMessage } from './api.ts';
import { t } from './i18n.ts';
import { downloadName } from './system.ts';

export async function saveFile(path: string, fallback: string): Promise<void> {
  const res = await fetch(path, { headers: { 'X-Arrhub': '1' }, credentials: 'same-origin', redirect: 'manual' });
  if (res.type === 'opaqueredirect') throw new ApiError(0, t('save.redirected'));
  if (!res.ok) {
    const type = res.headers.get('Content-Type');
    throw new ApiError(res.status, errorMessage(res.status, res.statusText, type, await res.text()));
  }
  saveBlob(await res.blob(), downloadName(res.headers.get('Content-Disposition'), fallback));
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
