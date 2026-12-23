export interface TcgOwnedCardState {
  cardId: string;
  count: number;
  firstObtainedAt: Date;
}

/** Un double augmente la quantité possédée ; seule la première occurrence d'une carte jamais vue est « nouvelle ». */
export function addOpenedCards(owned: readonly TcgOwnedCardState[], cardIds: readonly string[], at: Date): { cards: TcgOwnedCardState[]; isNew: boolean[] } {
  const cards = owned.map(card => ({ ...card }));
  const byId = new Map(cards.map(card => [card.cardId, card]));
  const isNew = cardIds.map(cardId => {
    const current = byId.get(cardId);
    if (current) {
      current.count++;
      return false;
    }
    const added = { cardId, count: 1, firstObtainedAt: at };
    cards.push(added);
    byId.set(cardId, added);
    return true;
  });
  return { cards, isNew };
}
