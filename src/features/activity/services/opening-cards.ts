import { peakHuntersGateway, type PeakHuntersCardDraw } from '../../../shared/peak-hunters';
import type { PackOpeningRecord } from './pack-opening.store';

/** Les cartes tirées, avec leur sommet ; un sommet retiré des données depuis le tirage est ignoré. */
export function openedCards(opening: Pick<PackOpeningRecord, 'cards'>): PeakHuntersCardDraw[] {
  return opening.cards.flatMap(card => {
    const mountain = peakHuntersGateway.mountainById(card.mountainId);
    return mountain ? [{ ...card, mountain, expeditionsSummary: '' }] : [];
  });
}
