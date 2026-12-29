import { type Node } from '@takumi-rs/core';
import { renderer2026 } from '../../../../shared/visual-identity/renderer-2026';
import type { LeaderboardView, PodiumView, RankCardView } from '../../rl-ranks.types';
import { shopLogo } from '../rl-shop.logo';
import { BACKGROUND_SRC, CardNode, renderCard, ridgeBackground, sceneNode } from './rl-card.kit';
import { RANK_CARD_WIDTH, leaderboardHeight, leaderboardNode, podiumHeight, podiumNode, rankCardHeight, rankCardNode } from './rl-rank.cards';
import { SHOP_IMAGE_WIDTH, shopPageHeight, shopPageNode, type ShopPage } from './rl-shop.card';

async function render(height: number, content: (logo: Buffer | null) => CardNode): Promise<Buffer> {
  const logo = await shopLogo();
  return renderCard((background) => sceneNode(RANK_CARD_WIDTH, height, background, content(logo)), RANK_CARD_WIDTH, height);
}

export const rankImages2026 = {
  rankCard: (view: RankCardView) => render(rankCardHeight(), (logo) => rankCardNode(view, logo)),
  leaderboard: (view: LeaderboardView) => render(leaderboardHeight(view), (logo) => leaderboardNode(view, logo)),
  podium: (view: PodiumView) => render(podiumHeight(view), (logo) => podiumNode(view, logo)),
};

export type ShopPageContent = Omit<ShopPage, 'logo' | 'background'>;

export async function shopPageDrawer2026(): Promise<(page: ShopPageContent) => Promise<Buffer>> {
  const [renderer, logo, background] = await Promise.all([renderer2026(), shopLogo(), ridgeBackground()]);
  const images = background ? [{ src: BACKGROUND_SRC, data: background }] : [];
  return async (page) => {
    const node = shopPageNode({ ...page, logo, background: background ? BACKGROUND_SRC : null });
    const png = await renderer.render(node as Node, { width: SHOP_IMAGE_WIDTH, height: shopPageHeight(page.lines.length), format: 'png', images });
    return Buffer.from(png);
  };
}
