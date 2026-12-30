import { resolveTcgFrame, type TcgStyleView } from '../../../src/features/tcg/tcg-style';
import { tcgAssetUrl, type TcgCardView, type TcgConfigView, type TcgSetView } from '../../../src/features/tcg/tcg.types';
import type { TcgCardFace, TcgCardOverlay, TcgCardSet } from '../components/tcg/TcgCard';
import { previewAssetUrl } from './tcg-admin-preview';

export const tcgImageUrl = (assetId: string): string => previewAssetUrl(assetId) ?? tcgAssetUrl(assetId);

export const tcgCardSet = (set: TcgSetView): TcgCardSet => ({ code: set.code, name: set.name, icon: set.icon, total: set.printedTotal });

export function tcgCardFace(card: TcgCardView): TcgCardFace {
  return { ...card, imageUrl: card.imageAssetId ? tcgImageUrl(card.imageAssetId) : card.imageUrl };
}

export interface TcgCardLook {
  overlay: TcgCardOverlay | null;
  customCss: string | null;
}

export function tcgCardLook(card: TcgCardView, set: TcgSetView | null, config: TcgConfigView | null, styles: readonly TcgStyleView[] | undefined): TcgCardLook {
  const frame = resolveTcgFrame(card, set?.overlays, config?.overlays, styles);
  return {
    overlay: frame.overlay ? { url: tcgImageUrl(frame.overlay.assetId), hideText: frame.overlay.hideText } : null,
    customCss: frame.style?.css ?? null,
  };
}
