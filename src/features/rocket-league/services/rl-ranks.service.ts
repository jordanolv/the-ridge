import { toParisDayYMD } from '../../../shared/time/day-split';
import { RL_RANKS_TIME } from '../rocket-league.constants';
import { RlLogger } from '../rocket-league.types';
import {
  KnownRanks,
  PlayerTotals,
  PlaylistRank,
  PrimePlayersApi,
  RankRolesGateway,
  RankRolesStatus,
  RlLink,
  RlLinkStore,
  RlRankConfigStore,
  RoleSyncScope,
} from '../rl-ranks.types';
import { describePrimeError } from './prime.client';
import { RankedMember, PlaylistStanding, freshestRanks, rankRolePlan, serverStandings } from './ranking.rules';
import { RlPlayerData } from './rl-player-data';
import { parisMinuteOfDay, parseShopTime } from './shop.rules';

export interface RlRanksDeps {
  token: string | null;
  prime: PrimePlayersApi | null;
  players: RlPlayerData | null;
  links: RlLinkStore;
  config: RlRankConfigStore;
  roles: RankRolesGateway;
  log: RlLogger;
  now: () => Date;
}

export type LinkResult =
  | { outcome: 'linked'; epicName: string }
  | { outcome: 'disabled' | 'invalid' | 'not-found' | 'taken' }
  | { outcome: 'failed'; error: string };

export type RankLookup =
  | { outcome: 'ok'; link: RlLink; ranks: PlaylistRank[]; totals: PlayerTotals }
  | { outcome: 'disabled' | 'not-linked' }
  | { outcome: 'failed'; error: string };

export interface KnownStandings {
  linkedCount: number;
  standings: PlaylistStanding[];
  takenAt: Map<string, number>;
}

export type MemberKnownRanks = { link: RlLink; known: KnownRanks | null } | { link: null; known: null };

export type StandingsLookup =
  | { outcome: 'ok'; linkedCount: number; standings: PlaylistStanding[] }
  | { outcome: 'disabled' }
  | { outcome: 'failed'; error: string };

export interface ActivityRanksSnapshot {
  status: 'ok' | 'disabled' | 'unavailable';
  linkedCount: number;
  myLink: RlLink | null;
  myRanks: PlaylistRank[];
  myTotals: PlayerTotals | null;
  members: RankedMember[];
}

const EPIC_NAME_MAX = 64;
const ONLY_LISTED: RoleSyncScope = { stripUnlisted: false, untouched: new Set() };
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function cleanEpicName(raw: string): string | null {
  const name = raw.trim();
  if (!name || name.length > EPIC_NAME_MAX || CONTROL_CHARS.test(name)) return null;
  return name;
}

export class RlRanksService {
  private readonly memberQueues = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: RlRanksDeps) {}

  get enabled(): boolean {
    return this.deps.prime !== null && this.deps.players !== null;
  }

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  private describe(error: unknown): string {
    return describePrimeError(error, this.deps.token);
  }

  async link(discordId: string, rawName: string): Promise<LinkResult> {
    const { prime, players } = this.deps;
    if (!prime || !players) return { outcome: 'disabled' };
    const name = cleanEpicName(rawName);
    if (!name) return { outcome: 'invalid' };
    let resolved;
    try {
      resolved = await prime.resolveUser(name);
    } catch (error) {
      return { outcome: 'failed', error: this.describe(error) };
    }
    if (!resolved) return { outcome: 'not-found' };
    const { AccountID: accountId } = resolved;
    const epicName = resolved.DisplayName || name;
    return this.oneAtATimeFor(discordId, async (): Promise<LinkResult> => {
      const outcome = await this.deps.links.link({ discordId, accountId, epicName, linkedAt: this.nowS() });
      if (outcome === 'taken') return { outcome: 'taken' };
      await this.afterLink(discordId, accountId);
      return { outcome: 'linked', epicName };
    });
  }

  private oneAtATimeFor<T>(discordId: string, task: () => Promise<T>): Promise<T> {
    const run = (this.memberQueues.get(discordId) ?? Promise.resolve()).then(task);
    const settled = run.catch(() => undefined);
    this.memberQueues.set(discordId, settled);
    void settled.then(() => {
      if (this.memberQueues.get(discordId) === settled) this.memberQueues.delete(discordId);
    });
    return run;
  }

  private async afterLink(discordId: string, accountId: string): Promise<void> {
    const players = this.deps.players;
    if (!players) return;
    try {
      players.forget(accountId);
      const link = await this.deps.links.findByDiscordId(discordId);
      const snapshot = (await players.snapshots([accountId])).get(accountId);
      if (!snapshot) return;
      if (!link?.baseline) await this.deps.links.saveBaseline(discordId, accountId, snapshot);
      await this.syncMembers([{ discordId, epicName: link?.epicName ?? '', ranks: snapshot.ranks }], ONLY_LISTED);
    } catch (error) {
      this.deps.log('warning', 'Liaison RL incomplète', `Relevé initial impossible pour <@${discordId}> : ${this.describe(error)}`);
    }
  }

  unlink(discordId: string): Promise<boolean> {
    return this.oneAtATimeFor(discordId, async () => {
      const removed = await this.deps.links.unlink(discordId);
      if (!removed) return false;
      this.deps.players?.forget(removed.accountId);
      await this.syncMembers([{ discordId, epicName: removed.epicName, ranks: [] }], ONLY_LISTED).catch((error) => {
        this.deps.log('warning', 'Rôle de rank non retiré', `<@${discordId}> : ${this.describe(error)}`);
      });
      return true;
    });
  }

  async rankOf(discordId: string): Promise<RankLookup> {
    const players = this.deps.players;
    if (!players) return { outcome: 'disabled' };
    const link = await this.deps.links.findByDiscordId(discordId);
    if (!link) return { outcome: 'not-linked' };
    try {
      const ranks = (await players.ranksFor([link.accountId])).get(link.accountId) ?? [];
      const totals = await players.totalsFor(link.accountId);
      return { outcome: 'ok', link, ranks, totals };
    } catch (error) {
      return { outcome: 'failed', error: this.describe(error) };
    }
  }

  async rankedMembers(links?: RlLink[]): Promise<RankedMember[]> {
    const players = this.deps.players;
    if (!players) return [];
    const all = links ?? await this.deps.links.findAll();
    const ranks = await players.ranksFor(all.map((l) => l.accountId));
    return all.filter((l) => ranks.has(l.accountId)).map((l) => ({ discordId: l.discordId, epicName: l.epicName, ranks: ranks.get(l.accountId) ?? [] }));
  }

  async knownStandings(): Promise<KnownStandings | null> {
    if (!this.enabled) return null;
    const links = await this.deps.links.findAll();
    const cached = this.deps.players?.knownRanks(links.map((l) => l.accountId)) ?? new Map<string, KnownRanks>();
    const takenAt = new Map<string, number>();
    const members: RankedMember[] = [];
    for (const link of links) {
      const known = freshestRanks(link.baseline, cached.get(link.accountId));
      if (!known) continue;
      takenAt.set(link.discordId, known.takenAt);
      members.push({ discordId: link.discordId, epicName: link.epicName, ranks: known.ranks });
    }
    return { linkedCount: links.length, standings: serverStandings(members), takenAt };
  }

  async knownRanksOf(discordId: string): Promise<MemberKnownRanks | null> {
    if (!this.enabled) return null;
    const link = await this.deps.links.findByDiscordId(discordId);
    if (!link) return { link: null, known: null };
    const cached = this.deps.players?.knownRanks([link.accountId]).get(link.accountId);
    return { link, known: freshestRanks(link.baseline, cached) };
  }

  async standings(): Promise<StandingsLookup> {
    if (!this.enabled) return { outcome: 'disabled' };
    try {
      const links = await this.deps.links.findAll();
      return { outcome: 'ok', linkedCount: links.length, standings: serverStandings(await this.rankedMembers(links)) };
    } catch (error) {
      return { outcome: 'failed', error: this.describe(error) };
    }
  }

  async activitySnapshot(viewerId: string): Promise<ActivityRanksSnapshot> {
    const links = await this.deps.links.findAll();
    const myLink = links.find((l) => l.discordId === viewerId) ?? null;
    const players = this.deps.players;
    if (!this.enabled || !players) {
      return { status: 'disabled', linkedCount: links.length, myLink, myRanks: [], myTotals: null, members: [] };
    }
    try {
      const members = await this.rankedMembers(links);
      const myRanks = myLink ? members.find((m) => m.discordId === viewerId)?.ranks ?? [] : [];
      const myTotals = myLink ? await players.totalsFor(myLink.accountId) : null;
      return { status: 'ok', linkedCount: links.length, myLink, myRanks, myTotals, members };
    } catch (error) {
      this.deps.log('warning', 'Ranks RL indisponibles (Activity)', this.describe(error));
      return { status: 'unavailable', linkedCount: links.length, myLink, myRanks: [], myTotals: null, members: [] };
    }
  }

  private async syncMembers(members: RankedMember[], scope: RoleSyncScope): Promise<number> {
    const settings = await this.deps.config.getRankSettings();
    if (!settings.rankRolesEnabled || settings.rankRoles.length === 0) return 0;
    return this.deps.roles.sync(rankRolePlan(members, settings.rankRoles), settings.rankRoles.map((b) => b.roleId), scope);
  }

  async syncRoles(): Promise<RankRolesStatus> {
    const at = this.nowS();
    const settings = await this.deps.config.getRankSettings();
    if (!this.enabled || !settings.rankRolesEnabled || settings.rankRoles.length === 0) {
      return { at, changed: 0, problem: null };
    }
    const problem = await this.deps.roles.problem(settings.rankRoles.map((b) => b.roleId));
    let status: RankRolesStatus;
    try {
      const links = await this.deps.links.findAll();
      const members = await this.rankedMembers(links);
      const known = new Set(members.map((m) => m.discordId));
      const untouched = new Set(links.map((l) => l.discordId).filter((id) => !known.has(id)));
      status = { at, changed: await this.syncMembers(members, { stripUnlisted: true, untouched }), problem };
    } catch (error) {
      status = { at, changed: 0, problem: problem ?? this.describe(error) };
    }
    await this.deps.config.saveRankRolesStatus(status);
    if (status.problem) this.deps.log('warning', 'Rôles de rank RL', status.problem);
    return status;
  }

  async rolesTick(): Promise<'not-due' | 'synced'> {
    const now = this.deps.now();
    if (!this.enabled || parisMinuteOfDay(now) < (parseShopTime(RL_RANKS_TIME) ?? 0)) return 'not-due';
    const settings = await this.deps.config.getRankSettings();
    if (!settings.rankRolesEnabled || settings.rankRoles.length === 0) return 'not-due';
    if (!(await this.deps.config.claimRankRolesDay(toParisDayYMD(now)))) return 'not-due';
    await this.syncRoles();
    return 'synced';
  }
}
