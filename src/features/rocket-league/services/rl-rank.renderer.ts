import { RlRankImages } from '../rl-ranks.types';
import { CardNode, renderCard, sceneNode } from './rl-card.kit';
import { RANK_CARD_WIDTH, leaderboardHeight, leaderboardNode, podiumHeight, podiumNode, rankCardHeight, rankCardNode } from './rl-rank.cards';
import { rankImages2026 } from './look-2026/rl-images.2026';

const render = (height: number, content: CardNode) => renderCard(sceneNode(RANK_CARD_WIDTH, height, content), RANK_CARD_WIDTH, height);

export const TakumiRankImages: RlRankImages = {
  rankCard: (view, look) => (look === '2026' ? rankImages2026.rankCard(view) : render(rankCardHeight(), rankCardNode(view))),
  leaderboard: (view, look) => (look === '2026' ? rankImages2026.leaderboard(view) : render(leaderboardHeight(view), leaderboardNode(view))),
  podium: (view, look) => (look === '2026' ? rankImages2026.podium(view) : render(podiumHeight(view), podiumNode(view))),
};
