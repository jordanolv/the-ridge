import { useMemo, type CSSProperties, type PointerEvent } from 'react';
import { scopeTcgStyle, tcgStyleKey } from '../../../../src/features/tcg/tcg-style';
import { isHoloRarity, isOutOfSet, TCG_RARITY_COLORS, TCG_RARITY_LABELS, TCG_RARITY_SYMBOLS, type TcgRarity } from '../../../../src/features/tcg/tcg.types';
import { TcgFullArtFrame, TcgGem } from './TcgFrame';
import './tcg-card.css';

export interface TcgCardFace {
  number: number;
  title: string;
  subtitle?: string | null;
  categoryLabel: string;
  rarity: TcgRarity;
  fullArt: boolean;
  flavorText?: string;
  quote?: string | null;
  accentColor?: string | null;
  artistCredit?: string | null;
  imageUrl?: string | null;
  imageFocusY?: number;
}

export interface TcgCardOverlay {
  url: string;
  hideText: boolean;
}

export interface TcgCardSet {
  code: string;
  name: string;
  icon?: string;
  total?: number;
}

export type TcgCardSize = 'sm' | 'md' | 'lg';

const pad = (value: number) => String(Math.max(0, value)).padStart(3, '0');

const titleScale = (title: string) => {
  const length = [...title].length;
  return length <= 14 ? 1 : length <= 20 ? 0.84 : length <= 28 ? 0.7 : 0.6;
};

function trackFoil(event: PointerEvent<HTMLDivElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}%`);
  event.currentTarget.style.setProperty('--my', `${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
}

function Artwork({ card, glyph }: { card: TcgCardFace; glyph: string }) {
  if (card.imageUrl) {
    return <img className="tcg-card__art" data-tcg="illustration" src={card.imageUrl} alt="" draggable={false} style={{ objectPosition: `50% ${card.imageFocusY ?? 20}%` }} />;
  }
  return (
    <div className="tcg-card__art tcg-card__art--empty" data-tcg="illustration">
      <span>{glyph}</span>
    </div>
  );
}

function RarityLine({ card, color }: { card: TcgCardFace; color: string }) {
  return (
    <div className="tcg-card__badge" data-tcg="rarete">
      <TcgGem rarity={card.rarity} color={color} />
      <span>
        {TCG_RARITY_SYMBOLS[card.rarity]} {TCG_RARITY_LABELS[card.rarity]} · {card.categoryLabel}
      </span>
    </div>
  );
}

function Lore({ card }: { card: TcgCardFace }) {
  if (!card.flavorText && !card.quote) return null;
  return (
    <div className="tcg-card__text" data-tcg="texte">
      {card.flavorText && <p className="tcg-card__flavor" data-tcg="accroche">{card.flavorText}</p>}
      {card.quote && <p className="tcg-card__quote" data-tcg="citation">« {card.quote} »</p>}
    </div>
  );
}

function Footer({ card, set, color }: { card: TcgCardFace; set?: TcgCardSet; color: string }) {
  const numbering = set?.total ? `${pad(card.number)}/${pad(set.total)}` : pad(card.number);
  const credit = card.artistCredit ? `✎ ${card.artistCredit}` : set?.name;
  return (
    <div className="tcg-card__footer" data-tcg="pied">
      <span className="tcg-card__number" data-tcg="code">{set ? `${set.code} · ${numbering}` : numbering}</span>
      <span className="tcg-card__footer-gem">
        <TcgGem rarity={card.rarity} color={color} />
      </span>
      <span className="tcg-card__credit" data-tcg="credit">{credit}</span>
    </div>
  );
}

function Title({ card }: { card: TcgCardFace }) {
  return (
    <div className="tcg-card__heading" style={{ '--tcg-title-scale': titleScale(card.title) } as CSSProperties}>
      <div className="tcg-card__title" data-tcg="titre">{card.title}</div>
      {card.subtitle && <div className="tcg-card__subtitle" data-tcg="sous-titre">{card.subtitle}</div>}
    </div>
  );
}

interface LayoutProps {
  card: TcgCardFace;
  set?: TcgCardSet;
  color: string;
  glyph: string;
  overlay: TcgCardOverlay | null;
}

const OverlayImage = ({ overlay }: { overlay: TcgCardOverlay }) => <img className="tcg-card__overlay" data-tcg="overlay" src={overlay.url} alt="" draggable={false} />;

function FramedLayout({ card, set, color, glyph, overlay }: LayoutProps) {
  const showText = !overlay?.hideText;
  return (
    <>
      {overlay ? (
        <>
          <Artwork card={card} glyph={glyph} />
          <OverlayImage overlay={overlay} />
        </>
      ) : (
        <>
          <div className="tcg-card__cadre" data-tcg="cadre" />
          <div className="tcg-card__window" data-tcg="fenetre">
            <Artwork card={card} glyph={glyph} />
            {card.rarity === 'holo' && <div className="tcg-card__foil" data-tcg="holo" />}
          </div>
        </>
      )}
      {showText && (
        <>
          <div className="tcg-card__plate" data-tcg="bandeau">
            {!overlay && (
              <div className="tcg-card__seal" data-tcg="sceau">
                <span>{glyph}</span>
              </div>
            )}
            <Title card={card} />
            <span className="tcg-card__tag" data-tcg="serie">{set?.code ?? card.categoryLabel}</span>
          </div>
          <div className="tcg-card__cartouche" data-tcg="cartouche">
            <RarityLine card={card} color={color} />
            <Lore card={card} />
            <Footer card={card} set={set} color={color} />
          </div>
        </>
      )}
    </>
  );
}

function FullArtLayout({ card, set, color, glyph, overlay }: LayoutProps) {
  return (
    <>
      <Artwork card={card} glyph={glyph} />
      <div className="tcg-card__shade" data-tcg="ombre" />
      {overlay ? (
        <OverlayImage overlay={overlay} />
      ) : (
        <>
          <div className="tcg-card__cadre" data-tcg="cadre">
            <TcgFullArtFrame rarity={card.rarity} color={color} />
          </div>
          <div className="tcg-card__seal tcg-card__seal--floating" data-tcg="sceau">
            <span>{glyph}</span>
          </div>
        </>
      )}
      {!overlay?.hideText && (
        <>
          <div className="tcg-card__glass" data-tcg="cartouche">
            <RarityLine card={card} color={color} />
            <Title card={card} />
            <Lore card={card} />
          </div>
          <Footer card={card} set={set} color={color} />
        </>
      )}
    </>
  );
}

function useScopedCss(css: string | null | undefined): { key: string; css: string } | null {
  return useMemo(() => {
    if (!css?.trim()) return null;
    const key = tcgStyleKey(css);
    const scoped = scopeTcgStyle(css, key);
    return scoped.ok ? { key, css: scoped.css } : null;
  }, [css]);
}

export function TcgCard({
  card,
  set,
  overlay = null,
  customCss = null,
  size = 'md',
  className = '',
}: {
  card: TcgCardFace;
  set?: TcgCardSet;
  overlay?: TcgCardOverlay | null;
  customCss?: string | null;
  size?: TcgCardSize;
  className?: string;
}) {
  const custom = useScopedCss(customCss);
  const color = TCG_RARITY_COLORS[card.rarity];
  const shiny = isHoloRarity(card.rarity);
  const foil = shiny && (card.fullArt || card.rarity !== 'holo');
  const glyph = set?.icon || card.categoryLabel.charAt(0) || '★';
  const style = { '--tcg-rarity': color, '--tcg-accent': card.accentColor || color } as CSSProperties;
  const Layout = card.fullArt ? FullArtLayout : FramedLayout;

  return (
    <div
      className={`tcg-card tcg-card--${size} ${card.fullArt ? 'tcg-card--full' : 'tcg-card--framed'} ${overlay ? 'tcg-card--overlay' : ''} ${className}`}
      data-rarity={card.rarity}
      style={style}
      onPointerMove={shiny ? trackFoil : undefined}
      role="img"
      aria-label={`${card.title}, carte ${TCG_RARITY_LABELS[card.rarity].toLowerCase()}${isOutOfSet(card.rarity) ? ', hors série' : ''}`}
    >
      {custom && <style>{custom.css}</style>}
      <div className="tcg-card__body" data-tcg-style={custom?.key}>
        <Layout card={card} set={set} color={color} glyph={glyph} overlay={overlay} />
        {foil && <div className="tcg-card__foil" data-tcg="holo" />}
      </div>
    </div>
  );
}
