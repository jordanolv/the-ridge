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

export function exchangeCards(owned: readonly TcgOwnedCardState[], remove: readonly string[], add: readonly string[], at: Date): TcgOwnedCardState[] | null {
  const cards = owned.map(card => ({ ...card }));
  const byId = new Map(cards.map(card => [card.cardId, card]));
  for (const cardId of remove) {
    const current = byId.get(cardId);
    if (!current || current.count < 1) return null;
    current.count--;
  }
  return addOpenedCards(
    cards.filter(card => card.count > 0),
    add,
    at,
  ).cards;
}
