import { resolveTcgOverlay, tcgAssetUrl, type TcgCardView, type TcgConfigView, type TcgSetView } from '../../../src/features/tcg/tcg.types';
import type { TcgCardFace, TcgCardOverlay, TcgCardSet } from '../components/tcg/TcgCard';
import { previewAssetUrl } from './tcg-admin-preview';

export const tcgImageUrl = (assetId: string): string => previewAssetUrl(assetId) ?? tcgAssetUrl(assetId);

export const tcgCardSet = (set: TcgSetView): TcgCardSet => ({ code: set.code, name: set.name, icon: set.icon, total: set.cardCount });

export function tcgCardFace(card: TcgCardView): TcgCardFace {
  return { ...card, imageUrl: card.imageAssetId ? tcgImageUrl(card.imageAssetId) : card.imageUrl };
}

export function tcgCardOverlay(card: TcgCardView, set: TcgSetView | null, config: TcgConfigView | null): TcgCardOverlay | null {
  const overlay = resolveTcgOverlay(card, set?.overlays, config?.overlays);
  return overlay ? { url: tcgImageUrl(overlay.assetId), hideText: overlay.hideText } : null;
}
