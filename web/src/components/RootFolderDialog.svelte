<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { request } from '../lib/api.ts';
  import { folderPath } from '../lib/detail.ts';
  import { t } from '../lib/i18n.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), base, type, id, root, onpick }: { open?: boolean; base: string; type: ArrType; id: number; root: string; onpick: (path: string) => void } = $props();
  let roots = $state<{ id: number; path: string }[]>([]);
  let folder = $state('');
  let chosen = $state('');
  const bare = (path: string) => path.replace(/[\\/]+$/, '');

  $effect(() => {
    if (!open) return;
    chosen = bare(root);
    void load();
  });

  async function load() {
    const [list, own] = await Promise.all([request<{ id: number; path: string }[]>('GET', `${base}/rootfolder`), request<{ folder: string }>('GET', `${base}/${type === 'sonarr' ? 'series' : 'movie'}/${id}/folder`)]);
    roots = list;
    folder = own.folder;
  }

  async function confirm() {
    if (!folder) await load();
    onpick(folderPath(chosen, folder));
  }
</script>

<ConfirmDialog bind:open title={t(`detail.updatePath.${type}`)} label={t('detail.updatePathRun')} plain onconfirm={confirm}>
  <label class="field">
    <span>{t('list.rootFolderPath')}</span>
    <select class="input" bind:value={chosen}>
      {#each roots as r (r.id)}<option value={bare(r.path)}>{folderPath(r.path, folder)}</option>{/each}
    </select>
    <small class="dim">{t(`detail.updatePathHelp.${type}`)}</small>
  </label>
</ConfirmDialog>
