import type { Guild, User } from 'discord.js';
import type { RolesOutcome } from '../roles/refuge-roles.service';
import type { RefugeCard } from '../services/refuge-card';

export interface RefugeRequester {
  user: User;
  guild: Guild;
  inThread: boolean;
}

/** `reply` pour le membre, `share` pour l'écho public (sans les boutons qui n'ont de sens que pour lui). */
export interface SharedCards {
  reply: RefugeCard;
  share: RefugeCard;
}

export interface BalanceSnapshot {
  money: number;
  level: number;
  xp: { current: number; required: number };
  daily: { canClaim: boolean; nextAvailableAt: number | null };
  streak: number;
}

export type DailyClaim =
  | { status: 'claimed'; card: RefugeCard; streak: number; specialReward: boolean; streakAnnounced: boolean }
  | { status: 'refused'; message: string };

/** `expiresAfterMs` : la réponse privée s'efface après ce délai. */
export interface ExpiringCard {
  card: RefugeCard;
  expiresAfterMs: number | null;
}

export type RlCards = ({ status: 'ok' } & SharedCards) | { status: 'not-linked' } | { status: 'unavailable'; message: string };

/** Les services métier existants (profil, économie, daily, classements, Rocket League), vus du Refuge. */
export interface RefugeActionSources {
  profile(requester: RefugeRequester): Promise<SharedCards | null>;
  balance(userId: string): Promise<BalanceSnapshot | null>;
  /** `null` si le rendu échoue : le solde part alors en texte. */
  balanceBanner(money: number): Promise<Buffer | null>;
  claimDaily(requester: RefugeRequester): Promise<DailyClaim>;
  roles(requester: RefugeRequester): Promise<RolesOutcome>;
  expedition(requester: RefugeRequester): Promise<ExpiringCard>;
  leaderboard(requester: RefugeRequester): Promise<SharedCards>;
  rlRank(requester: RefugeRequester): Promise<RlCards>;
  rlLeaderboard(requester: RefugeRequester): Promise<RlCards>;
  rlTournaments(requester: RefugeRequester): Promise<RefugeCard>;
}
