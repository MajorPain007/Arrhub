import type { TitleArt } from './ambient.ts';

export const art = $state<{ title: TitleArt | null }>({ title: null });
