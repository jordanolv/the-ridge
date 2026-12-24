export type ArenaPreviewVariant = 'inscriptions' | 'en-cours' | 'terminee';

export function parsePreviewVariant(raw: string | undefined): ArenaPreviewVariant {
  return raw === 'inscriptions' || raw === 'terminee' ? raw : 'en-cours';
}
