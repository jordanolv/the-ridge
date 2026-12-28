import { RlRankImages } from '../rl-ranks.types';
import { CardNode, renderCard, sceneNode } from './rl-card.kit';
import { RANK_CARD_WIDTH, leaderboardHeight, leaderboardNode, podiumHeight, podiumNode, rankCardHeight, rankCardNode } from './rl-rank.cards';

const render = (height: number, content: CardNode) => renderCard(sceneNode(RANK_CARD_WIDTH, height, content), RANK_CARD_WIDTH, height);

export const TakumiRankImages: RlRankImages = {
  rankCard: (view) => render(rankCardHeight(), rankCardNode(view)),
  leaderboard: (view) => render(leaderboardHeight(view), leaderboardNode(view)),
  podium: (view) => render(podiumHeight(view), podiumNode(view)),
};
