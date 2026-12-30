import type { AppRoute } from './router.ts';

export const popup = $state<{ route: AppRoute | null }>({ route: null });

export function openEpisode(e: MouseEvent, route: AppRoute) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  popup.route = route;
}
