import type { ContainerBuilder } from 'discord.js';
import type { ArenaChannelStore } from '../arena.ports';
import type { ArenaChannelContext } from './arena-channel.service';
import { revealReply, revealUnavailable } from './arena-matchday.views';

export interface ArenaRevealDeps {
  store: Pick<ArenaChannelStore, 'byEdition'>;
  resolve: (editionId: string) => Promise<ArenaChannelContext | null>;
  now: () => Date;
}

export class ArenaRevealService {
  constructor(private readonly deps: ArenaRevealDeps) {}

  async reveal(editionId: string, matchId: string): Promise<ContainerBuilder> {
    const [record, context] = await Promise.all([this.deps.store.byEdition(editionId), this.deps.resolve(editionId)]);
    const post = record?.replays.find(candidate => candidate.matchId === matchId);
    const match = context?.edition.matches.find(candidate => candidate.id === matchId);
    if (!context || !post || !match?.winner || match.bye) return revealUnavailable();
    return revealReply(context.edition, context.discipline, match, post, this.deps.now());
  }
}
