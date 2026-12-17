import { PRIME_CALL_SPACING_MS, SKILLS_CACHE_S, SKILLS_PER_REQUEST, STATS_CACHE_S } from '../rocket-league.constants';
import { KnownRanks, PlayerSnapshot, PlayerTotals, PlaylistRank, PrimePlayersApi, PrimeStat } from '../rl-ranks.types';
import { epicPlayerId } from './prime.client';
import { playlistRanks } from './rank.rules';
import { chunk } from './shop.rules';

interface Cached<T> {
  at: number;
  value: T;
}

export interface RlPlayerDataDeps {
  prime: PrimePlayersApi;
  now: () => Date;
  sleep?: (ms: number) => Promise<void>;
  onStatError?: (accountId: string, stat: PrimeStat, error: unknown) => void;
}

const accountOf = (playerId: string) => playerId.split('|')[1] ?? playerId;
const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class RlPlayerData {
  private readonly ranks = new Map<string, Cached<PlaylistRank[]>>();
  private readonly totals = new Map<string, Cached<PlayerTotals>>();
  private lastCallAt = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: RlPlayerDataDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  private spaced<T>(call: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.lastCallAt + PRIME_CALL_SPACING_MS - this.deps.now().getTime();
      if (this.lastCallAt > 0 && wait > 0) await (this.deps.sleep ?? defaultSleep)(wait);
      try {
        return await call();
      } finally {
        this.lastCallAt = this.deps.now().getTime();
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  knownRanks(accountIds: string[]): Map<string, KnownRanks> {
    const known = new Map<string, KnownRanks>();
    for (const id of accountIds) {
      const cached = this.ranks.get(id);
      if (cached) known.set(id, { takenAt: cached.at, ranks: cached.value });
    }
    return known;
  }

  async ranksFor(accountIds: string[], options: { fresh?: boolean } = {}): Promise<Map<string, PlaylistRank[]>> {
    const nowS = this.nowS();
    const result = new Map<string, PlaylistRank[]>();
    const missing: string[] = [];
    for (const id of new Set(accountIds)) {
      const cached = this.ranks.get(id);
      if (!options.fresh && cached && nowS - cached.at < SKILLS_CACHE_S) result.set(id, cached.value);
      else missing.push(id);
    }
    for (const ids of chunk(missing, SKILLS_PER_REQUEST)) {
      const players = await this.spaced(() => this.deps.prime.getPlayersSkills(ids.map(epicPlayerId)));
      for (const player of players) {
        const id = accountOf(player.PlayerID);
        if (!ids.includes(id)) continue;
        const ranks = playlistRanks(player.Skills);
        this.ranks.set(id, { at: nowS, value: ranks });
        result.set(id, ranks);
      }
    }
    return result;
  }

  async totalsFor(accountId: string, options: { fresh?: boolean; strict?: boolean } = {}): Promise<PlayerTotals> {
    const cached = this.totals.get(accountId);
    if (!options.fresh && cached && this.nowS() - cached.at < STATS_CACHE_S) return cached.value;
    const strict = Boolean(options.strict);
    const [wins, mvps] = [await this.stat(accountId, 'Wins', strict), await this.stat(accountId, 'MVPs', strict)];
    const value = { wins, mvps };
    if (wins !== null || mvps !== null) this.totals.set(accountId, { at: this.nowS(), value });
    return value;
  }

  private async stat(accountId: string, stat: PrimeStat, strict: boolean): Promise<number | null> {
    let value: number | null;
    try {
      value = await this.spaced(() => this.deps.prime.getStatValue(epicPlayerId(accountId), stat));
    } catch (error) {
      if (strict) throw error;
      this.deps.onStatError?.(accountId, stat, error);
      return null;
    }
    if (strict && value === null) throw new Error(`${stat} illisible pour ${accountId}`);
    return value;
  }

  async snapshots(accountIds: string[], options: { strict?: boolean } = {}): Promise<Map<string, PlayerSnapshot>> {
    const ranks = await this.ranksFor(accountIds, { fresh: true });
    const snapshots = new Map<string, PlayerSnapshot>();
    for (const id of accountIds) {
      const playerRanks = ranks.get(id);
      if (!playerRanks && options.strict) throw new Error(`Aucun rank renvoyé pour ${id}`);
      if (!playerRanks) continue;
      const totals = await this.totalsFor(id, { fresh: true, strict: options.strict });
      snapshots.set(id, { takenAt: this.nowS(), ranks: playerRanks, ...totals });
    }
    return snapshots;
  }

  forget(accountId: string): void {
    this.ranks.delete(accountId);
    this.totals.delete(accountId);
  }
}
