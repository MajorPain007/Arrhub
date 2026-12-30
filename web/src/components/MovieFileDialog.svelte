<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import MultiPick from './MultiPick.svelte';
  import { request } from '../lib/api.ts';
  import { base, type MovieFileRecord } from '../lib/detail.ts';
  import { languageChoices, presetOf, qualityChoices, withRevision } from '../lib/files.ts';
  import { t } from '../lib/i18n.ts';

  let { open = $bindable(false), instance, file, onsaved }: { open?: boolean; instance: string; file?: MovieFileRecord; onsaved: () => Promise<void> } = $props();
  let qualities = $state<ReturnType<typeof qualityChoices>>([]);
  let languages = $state<{ id: number; name: string }[]>([]);
  let flags = $state<{ id: number; name: string }[]>([]);
  let form = $state({ quality: '', proper: false, real: false, languages: [] as number[], flags: [] as number[], edition: '', releaseGroup: '' });

  $effect(() => {
    if (open) untrack(() => void load(file!));
  });

  async function load(f: MovieFileRecord) {
    form = { ...presetOf([f]), flags: [], edition: f.edition ?? '', releaseGroup: f.releaseGroup ?? '' };
    const get = <T,>(path: string) => request<T>('GET', `${base(instance)}/${path}`);
    const [q, l, i] = await Promise.all([get<Parameters<typeof qualityChoices>[0]>('qualitydefinition'), get<{ id: number; name: string }[]>('language'), get<{ id: number; name: string }[]>('indexerflag')]);
    qualities = qualityChoices(q);
    languages = languageChoices(l);
    flags = i;
    form.flags = i.filter((x) => ((f.indexerFlags ?? 0) & x.id) === x.id).map((x) => x.id);
  }

  async function save() {
    const quality = withRevision(qualities.find((q) => q.key === form.quality)!.value, form.proper, form.real);
    await request('PUT', `${base(instance)}/moviefile/bulk`, [{ id: file!.id, quality, languages: languages.filter((l) => form.languages.includes(l.id)), indexerFlags: form.flags.reduce((sum, id) => sum | id, 0), edition: form.edition, releaseGroup: form.releaseGroup }]);
    await onsaved();
  }
</script>

<ConfirmDialog bind:open title="{t('manual.editFile')} - {file?.relativePath ?? ''}" label={t('files.save')} onconfirm={save}>
  <label class="field"><span>{t('act.col.quality')}</span><select class="input" bind:value={form.quality}>{#each qualities as q (q.key)}<option value={q.key}>{q.label}</option>{/each}</select></label>
  <div class="field"><label class="check"><input type="checkbox" bind:checked={form.proper} />{t('files.proper')}</label></div>
  <div class="field"><label class="check"><input type="checkbox" bind:checked={form.real} />{t('files.real')}</label></div>
  <div class="field"><span>{t('act.col.languages')}</span><MultiPick label={t('act.col.languages')} options={languages} bind:value={form.languages} /></div>
  <div class="field"><span>{t('release.col.flags')}</span><MultiPick label={t('release.col.flags')} options={flags} bind:value={form.flags} /></div>
  <label class="field"><span>{t('parse.edition')}</span><input class="input" bind:value={form.edition} /></label>
  <label class="field"><span>{t('act.col.group')}</span><input class="input" bind:value={form.releaseGroup} /></label>
</ConfirmDialog>
