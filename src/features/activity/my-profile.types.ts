export interface MyProfileSummary {
  bio: string | null;
  bioMaxLength: number;
  /** `null` : Rocket League n'est pas branché sur ce serveur. */
  rocketLeague: { epicName: string | null } | null;
  memberSince: string | null;
}

export type SaveBioFailure = 'invalid' | 'too-long' | 'no-account';

export type SaveBioResult = { ok: true; bio: string | null } | { ok: false; reason: SaveBioFailure };
