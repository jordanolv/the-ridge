import { BIO_MAX_LENGTH, normalizeBio } from '../../../shared/user/profile-bio';
import type { MemberProfileAccount } from '../../../shared/user/member-profile';
import type { MyProfileSummary, SaveBioResult } from '../my-profile.types';

export type MyProfileAccount = MemberProfileAccount;

export interface ActivityMyProfileDeps {
  readAccount(userId: string): Promise<MyProfileAccount | null>;
  writeBio(userId: string, bio: string | null): Promise<boolean>;
  rocketLeague: { enabled(): boolean; epicName(userId: string): Promise<string | null> };
}

async function rocketLeagueLink(userId: string, deps: ActivityMyProfileDeps): Promise<MyProfileSummary['rocketLeague']> {
  if (!deps.rocketLeague.enabled()) return null;
  return { epicName: await deps.rocketLeague.epicName(userId).catch(() => null) };
}

export async function myProfileSummary(userId: string, deps: ActivityMyProfileDeps): Promise<MyProfileSummary> {
  const [account, rocketLeague] = await Promise.all([deps.readAccount(userId), rocketLeagueLink(userId, deps)]);
  return {
    bio: account?.bio ?? null,
    bioMaxLength: BIO_MAX_LENGTH,
    rocketLeague,
    memberSince: account?.registeredAt?.toISOString() ?? null,
  };
}

export async function saveMyBio(userId: string, input: unknown, deps: ActivityMyProfileDeps): Promise<SaveBioResult> {
  const bio = normalizeBio(input);
  if (!bio.ok) return bio;
  if (!(await deps.writeBio(userId, bio.bio))) return { ok: false, reason: 'no-account' };
  return { ok: true, bio: bio.bio };
}
