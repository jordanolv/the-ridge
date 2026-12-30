export const BIO_MAX_LENGTH = 500;

export type BioInput = { ok: true; bio: string | null } | { ok: false; reason: 'invalid' | 'too-long' };

export function normalizeBio(raw: unknown): BioInput {
  if (raw === null || raw === undefined) return { ok: true, bio: null };
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid' };
  const bio = raw.trim();
  if (bio.length > BIO_MAX_LENGTH) return { ok: false, reason: 'too-long' };
  return { ok: true, bio: bio.length > 0 ? bio : null };
}
