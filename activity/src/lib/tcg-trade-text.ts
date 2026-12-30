import type { TcgTradeBalance } from '../../../src/features/tcg/tcg-selection';
import { TCG_RARITY_SYMBOLS, type TcgRarity, type TcgTradeFailure, type TcgTradeGuard, type TcgTradeStatus } from '../../../src/features/tcg/tcg.types';

export const TRADE_ERRORS: Record<TcgTradeFailure, string> = {
  disabled: 'Les échanges ouvrent avec le TCG.',
  self: 'Tu ne peux pas échanger avec toi-même.',
  cards: 'Choisis autant de cartes de chaque côté (1 à 3).',
  untradeable: 'Les Secrètes Or ne s’échangent pas.',
  unequal: 'Les cartes doivent être de même rareté, carte pour carte.',
  guard: 'Échange impossible pour le moment.',
  missing: 'Une de tes cartes n’est plus disponible (déjà proposée ailleurs ?).',
  unavailable: 'Une des cartes demandées n’est plus disponible.',
  'too-many': 'Tu as déjà 5 offres en attente : attends une réponse ou annule-en une.',
  limit: 'Limite d’échanges de la semaine atteinte (pour toi ou l’autre membre).',
  trade: 'Cette offre n’est plus ouverte.',
  expired: 'Cette offre a expiré.',
  busy: 'Échange en cours de finalisation : réessaie dans un instant.',
};

export const TRADE_GUARDS: Record<TcgTradeGuard, string> = {
  'proposer-not-member': 'Il faut être sur le serveur pour échanger.',
  'target-not-member': 'Ce membre n’est plus sur le serveur.',
  'proposer-new-member': 'Ton arrivée sur le serveur est trop récente pour échanger.',
  'target-new-member': 'L’arrivée de ce membre sur le serveur est trop récente pour échanger.',
  'proposer-new-account': 'Ton compte Discord est trop récent pour échanger.',
  'target-new-account': 'Le compte Discord de ce membre est trop récent pour échanger.',
};

export const tradeErrorText = (result: { reason: TcgTradeFailure; guard?: TcgTradeGuard }) =>
  result.reason === 'guard' && result.guard ? TRADE_GUARDS[result.guard] : TRADE_ERRORS[result.reason];

export const TRADE_STATUS_LABELS: Record<TcgTradeStatus, string> = {
  pending: 'En attente',
  accepting: 'En cours',
  failing: 'En cours',
  completed: 'Conclu',
  refused: 'Refusé',
  cancelled: 'Annulé',
  countered: 'Contre-offre',
  expired: 'Expiré',
  failed: 'Échoué',
  blocked: 'Bloqué',
};

export const cardLabel = (card: { title: string; rarity: TcgRarity }) => `${TCG_RARITY_SYMBOLS[card.rarity]} ${card.title}`;

export function tradeBalanceText(balance: TcgTradeBalance, tolerance: number, maxCards: number): string {
  const texts: Record<TcgTradeBalance, string> = {
    empty: 'Choisis les cartes de chaque côté.',
    uneven: 'Autant de cartes de chaque côté, carte pour carte.',
    'too-many': `${maxCards} cartes au plus de chaque côté.`,
    untradeable: 'Les Secrètes Or ne s’échangent pas.',
    unequal: tolerance === 0 ? 'Pas équivalent : les cartes doivent être de même rareté.' : `Pas équivalent : ${tolerance} rareté${tolerance > 1 ? 's' : ''} d’écart au plus, carte pour carte.`,
    equivalent: 'Offre équivalente',
  };
  return texts[balance];
}
