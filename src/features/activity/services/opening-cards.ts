import { MountainService, type CardDraw } from '../../peak-hunters/services/mountain.service';
import type { PackOpeningRecord } from './pack-opening.store';

/** Les cartes tirées, avec leur sommet ; un sommet retiré des données depuis le tirage est ignoré. */
export function openedCards(opening: Pick<PackOpeningRecord, 'cards'>): CardDraw[] {
  return opening.cards.flatMap(card => {
    const mountain = MountainService.getById(card.mountainId);
    return mountain ? [{ ...card, mountain, expeditionsSummary: '' }] : [];
  });
}
