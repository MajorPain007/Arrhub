export function examplesPath(base: string, naming: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(naming)) query.set(key, String(value));
  return `${base}/config/naming/examples?${query}`;
}

type ExampleLabel = 'naming.example' | 'naming.single' | 'naming.multi' | 'naming.movie';

const exampleKeys: Record<string, [ExampleLabel, string][]> = {
  standardEpisodeFormat: [
    ['naming.single', 'singleEpisodeExample'],
    ['naming.multi', 'multiEpisodeExample'],
  ],
  dailyEpisodeFormat: [['naming.example', 'dailyEpisodeExample']],
  animeEpisodeFormat: [
    ['naming.single', 'animeEpisodeExample'],
    ['naming.multi', 'animeMultiEpisodeExample'],
  ],
  seriesFolderFormat: [['naming.example', 'seriesFolderExample']],
  seasonFolderFormat: [['naming.example', 'seasonFolderExample']],
  specialsFolderFormat: [['naming.example', 'specialsFolderExample']],
  standardMovieFormat: [['naming.movie', 'movieExample']],
  movieFolderFormat: [['naming.example', 'movieFolderExample']],
};

export const examplesOf = (key: string, examples: Record<string, unknown>): { label: ExampleLabel; text: string }[] =>
  (exampleKeys[key] ?? []).flatMap(([label, k]) => (typeof examples[k] === 'string' && examples[k] ? [{ label, text: examples[k] }] : []));
