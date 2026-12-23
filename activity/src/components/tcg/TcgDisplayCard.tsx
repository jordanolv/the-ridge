import type { TcgDisplayCard as TcgDisplayCardView } from '../../../../src/features/tcg/tcg.types';
import { tcgImageUrl } from '../../lib/tcg-display';
import { TcgCard, type TcgCardSize } from './TcgCard';

export function TcgDisplayCard({ entry, size = 'sm' }: { entry: TcgDisplayCardView; size?: TcgCardSize }) {
  const { card, set, overlay, css } = entry;
  return (
    <TcgCard
      card={{ ...card, imageUrl: card.imageAssetId ? tcgImageUrl(card.imageAssetId) : card.imageUrl }}
      set={{ code: set.code, name: set.name, icon: set.icon, total: set.printedTotal }}
      overlay={overlay ? { url: tcgImageUrl(overlay.assetId), hideText: overlay.hideText } : null}
      customCss={css}
      size={size}
    />
  );
}
