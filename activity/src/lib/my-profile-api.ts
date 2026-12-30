import type { MyProfileSummary, SaveBioResult } from '../../../src/features/activity/my-profile.types';
import { getJson } from './http';
import type { Session } from './session';

const SAMPLE_BIO_MAX_LENGTH = 500;

let sampleBio: string | null = 'Grimpeur du dimanche, vocal tous les soirs.';

export const sampleMyProfile = (): MyProfileSummary => ({
  bio: sampleBio,
  bioMaxLength: SAMPLE_BIO_MAX_LENGTH,
  rocketLeague: { epicName: 'Grimpeur.RL' },
  memberSince: '2025-03-14T18:00:00.000Z',
});

export async function fetchMyProfile(session: Session): Promise<MyProfileSummary> {
  if (session.mode === 'preview') return sampleMyProfile();
  return getJson<MyProfileSummary>('/api/activity/me', session.accessToken);
}

export async function saveMyBio(session: Session, bio: string): Promise<SaveBioResult> {
  if (session.mode === 'preview') {
    const trimmed = bio.trim();
    if (trimmed.length > SAMPLE_BIO_MAX_LENGTH) return { ok: false, reason: 'too-long' };
    sampleBio = trimmed || null;
    return { ok: true, bio: sampleBio };
  }
  const response = await fetch('/api/activity/me/bio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify({ bio }),
  });
  const payload = (await response.json().catch(() => null)) as SaveBioResult | null;
  if (!payload) throw new Error(`/api/activity/me/bio → ${response.status}`);
  return payload;
}
