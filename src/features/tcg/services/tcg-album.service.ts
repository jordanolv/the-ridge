import type { TcgStyleView } from '../tcg-style';
import { isTcgTradeable, type TcgAlbumSet, type TcgCardView, type TcgConfigView, type TcgSetView } from '../tcg.types';
import { displayCards } from './tcg-player.service';
import type { TcgTradeRelease } from './tcg-trade.rules';

export interface TcgAlbumDeps {
  config(guildId: string): Promise<TcgConfigView>;
  sets(guildId: string): Promise<TcgSetView[]>;
  cards(guildId: string, setId: string): Promise<TcgCardView[]>;
  styles(guildId: string): Promise<TcgStyleView[]>;
  owned(guildId: string, userId: string): Promise<Map<string, number>>;
  reserved(guildId: string, userId: string, release: TcgTradeRelease | null): Promise<Map<string, number>>;
}

export class TcgAlbumService {
  constructor(private readonly deps: TcgAlbumDeps) {}

  async sets(guildId: string, ownerId: string, release: TcgTradeRelease | null = null): Promise<TcgAlbumSet[]> {
    const [config, allSets, styles, owned, reserved] = await Promise.all([
      this.deps.config(guildId),
      this.deps.sets(guildId),
      this.deps.styles(guildId),
      this.deps.owned(guildId, ownerId),
      this.deps.reserved(guildId, ownerId, release),
    ]);
    const published = allSets.filter(set => set.status !== 'draft').sort((a, b) => a.sortOrder - b.sortOrder);
    const cardsBySet = await Promise.all(published.map(set => this.deps.cards(guildId, set.id)));
    const ownedCards = cardsBySet.flat().filter(card => owned.has(card.id));
    const displays = displayCards(ownedCards, published, config, styles);
    return published.map((set, index) => {
      const cards = [...cardsBySet[index]]
        .sort((a, b) => a.number - b.number)
        .map(card => {
          const count = owned.get(card.id) ?? 0;
          const free = Math.max(0, count - (reserved.get(card.id) ?? 0));
          return {
            id: card.id,
            number: card.number,
            rarity: card.rarity,
            count,
            tradeable: isTcgTradeable(card.rarity) ? free : 0,
            spare: Math.max(0, free - 1),
            display: count > 0 ? (displays.get(card.id) ?? null) : null,
          };
        });
      return {
        id: set.id,
        code: set.code,
        name: set.name,
        icon: set.icon,
        printedTotal: set.printedTotal,
        owned: cards.filter(card => card.count > 0).length,
        total: cards.length,
        cards,
      };
    });
  }
}
