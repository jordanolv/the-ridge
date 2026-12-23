import { RlRankImages } from '../rl-ranks.types';
import { CardNode, renderCard, sceneNode } from './rl-card.kit';
import { RANK_CARD_WIDTH, leaderboardHeight, leaderboardNode, podiumHeight, podiumNode, rankCardHeight, rankCardNode } from './rl-rank.cards';
import { shopLogo } from './rl-shop.logo';

async function render(height: number, content: (logo: Buffer | null) => CardNode): Promise<Buffer> {
  const logo = await shopLogo();
  return renderCard((background) => sceneNode(RANK_CARD_WIDTH, height, background, content(logo)), RANK_CARD_WIDTH, height);
}

export const TakumiRankImages: RlRankImages = {
  rankCard: (view) => render(rankCardHeight(), (logo) => rankCardNode(view, logo)),
  leaderboard: (view) => render(leaderboardHeight(view), (logo) => leaderboardNode(view, logo)),
  podium: (view) => render(podiumHeight(view), (logo) => podiumNode(view, logo)),
};
