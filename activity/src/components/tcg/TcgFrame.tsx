import { tcgRarityRank, type TcgRarity } from '../../../../src/features/tcg/tcg.types';

const W = 500;
const H = 700;

const bevelled = (inset: number, cut: number) =>
  `M${inset + cut} ${inset}H${W - inset - cut}L${W - inset} ${inset + cut}V${H - inset - cut}L${W - inset - cut} ${H - inset}H${inset + cut}L${inset} ${H - inset - cut}V${inset + cut}Z`;

function SideMarks({ chevrons }: { chevrons: boolean }) {
  const mid = H / 2;
  return (
    <g fill="none" strokeWidth={1.2}>
      <path d={`M12 ${mid - 40}V${mid + 40}M${W - 12} ${mid - 40}V${mid + 40}`} strokeWidth={3} />
      {chevrons && <path d={`M20 ${mid - 22}L32 ${mid}L20 ${mid + 22}M${W - 20} ${mid - 22}L${W - 32} ${mid}L${W - 20} ${mid + 22}M${W / 2 - 28} 20L${W / 2} 32L${W / 2 + 28} 20`} />}
    </g>
  );
}

export function TcgFullArtFrame({ rarity, color }: { rarity: TcgRarity; color: string }) {
  const rank = tcgRarityRank(rarity);
  return (
    <svg className="tcg-card__frame" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" stroke={color}>
      <path d={bevelled(12, 22)} fill="none" strokeWidth={1.6} />
      {rank >= tcgRarityRank('uncommon') && <path d={bevelled(19, 20)} fill="none" strokeWidth={0.7} opacity={0.55} />}
      {rank >= tcgRarityRank('legendary') && <path d={bevelled(25, 18)} fill="none" strokeWidth={0.6} opacity={0.45} />}
      {rank >= tcgRarityRank('epic') && <SideMarks chevrons={rank >= tcgRarityRank('legendary')} />}
      <path d={`M44 ${H - 46}H${W / 2 - 24}M${W / 2 + 24} ${H - 46}H${W - 44}`} strokeWidth={1} opacity={0.85} />
    </svg>
  );
}

const GEM_FACETS: Record<TcgRarity, string> = {
  common: 'M12 6 18 12 12 18 6 12Z',
  uncommon: 'M12 6 18 12 12 18 6 12Z M9 12H15',
  rare: 'M12 6 18 12 12 18 6 12Z M6 12H18',
  holo: 'M12 6 18 12 12 18 6 12Z M6 12H18 M9 9 15 15',
  epic: 'M12 6 18 12 12 18 6 12Z M6 12H18 M12 6V18',
  illustration: 'M12 6 18 12 12 18 6 12Z M6 12H18 M12 6V18 M9 9 15 15',
  legendary: 'M12 3 21 12 12 21 3 12Z M12 6 18 12 12 18 6 12Z M6 12H18 M12 6V18',
  secret: 'M12 3 21 12 12 21 3 12Z M12 6 18 12 12 18 6 12Z M6 12H18 M12 6V18 M9 9 15 15 M15 9 9 15',
};

export function TcgGem({ rarity, color }: { rarity: TcgRarity; color: string }) {
  return (
    <svg className="tcg-card__gem" data-tcg="gemme" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0.8 23.2 12 12 23.2 0.8 12Z" fill="#0b0816" stroke={color} strokeWidth={1.4} />
      <path d="M12 4.5 19.5 12 12 19.5 4.5 12Z" fill={color} opacity={rarity === 'common' ? 0.6 : 0.92} />
      <path d={GEM_FACETS[rarity]} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.6} />
    </svg>
  );
}
