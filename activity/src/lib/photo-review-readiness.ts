export type PhotoDisplay = 'empty' | 'loading' | 'shown' | 'error';

export type ReviewReadiness = 'ready' | 'loading' | 'broken';

/** Une décision porte sur la révision affichée : toutes ses photos doivent être à l'écran, pas celles d'une révision précédente. */
export function reviewReadiness(urls: readonly string[], displays: Readonly<Record<string, PhotoDisplay>>): ReviewReadiness {
  if (urls.some(url => displays[url] === 'error')) return 'broken';
  return urls.every(url => displays[url] === 'shown') ? 'ready' : 'loading';
}
