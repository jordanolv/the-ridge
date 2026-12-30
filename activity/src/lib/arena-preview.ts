export type ArenaPreviewVariant = 'inscriptions' | 'en-cours' | 'terminee' | 'ligue';

export function parsePreviewVariant(raw: string | undefined): ArenaPreviewVariant {
  return raw === 'inscriptions' || raw === 'terminee' || raw === 'ligue' ? raw : 'en-cours';
}
