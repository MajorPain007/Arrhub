<script lang="ts">
  const paths = {
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    plus: 'M12 5v14M5 12h14',
    chevron: 'M6 9l6 6 6-6',
    refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
    edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    activity: 'M3 12h4l3-8 4 16 3-8h4',
    settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6',
    diagnostics: 'M3 12h3l2-5 4 10 2-5h7',
    api: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
    film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
    server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
    pause: 'M9 5v14M15 5v14',
    play: 'M7 5l12 7-12 7z',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM16 16l5 5',
    folder: 'M3 6h6l2 2h10v11H3z',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    grip: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01',
    sort: 'M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3',
    filter: 'M4 5h16l-6 8v6l-4-2v-4z',
    view: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    select: 'M4 4h16v16H4zM8 12l3 3 5-6',
    rss: 'M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M6 19h.01',
    logs: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
    gauge: 'M4 18a8 8 0 1 1 16 0M12 18l4-6',
    save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
    menu: 'M4 7h16M4 12h16M4 17h16',
    home: 'M4 11l8-7 8 7M6 9v11h12V9',
    tv: 'M3 7h18v13H3zM8 3l4 4 4-4',
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
    user: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 20a8 8 0 0 1 16 0',
    inbox: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5',
    panel: 'M4 4h16v16H4zM9 4v16',
    bookmark: 'M6 4h12v17l-6-4-6 4z',
    sitemap: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
    file: 'M6 3h8l5 5v13H6zM14 3v5h5',
    history: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5M12 8v4l3 2',
  } as const;

  let { name, size = 18 }: { name: keyof typeof paths; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>

<style>
  svg {
    flex: none;
  }
</style>
