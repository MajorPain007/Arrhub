const query = window.matchMedia('(max-width: 768px)');

export const narrow = $state({ on: query.matches });

query.addEventListener('change', (e) => {
  narrow.on = e.matches;
});
