import type { ReactNode } from 'react';
import summitSticker from '../../../../assets/visual-identity/summit-sticker.webp';

export function ThievesHero({ meta, title, subtitle }: { meta: ReactNode; title: ReactNode; subtitle?: ReactNode }) {
  return (
    <header className="thieves-hero animate-rise">
      <div className="thieves-hero__meta">{meta}</div>
      <h1 className="thieves-hero__title thieves-display">{title}</h1>
      {subtitle && <p className="thieves-hero__subtitle">{subtitle}</p>}
      <img src={summitSticker} alt="" aria-hidden className="thieves-hero__summit" />
    </header>
  );
}
