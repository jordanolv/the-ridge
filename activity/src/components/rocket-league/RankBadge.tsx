import { useId } from 'react';

interface RankPalette {
  id: string;
  color: string;
  light: string;
  dark: string;
}

const GROUPS: RankPalette[] = [
  { id: 'bronze', color: '#c27a44', light: '#f0b583', dark: '#7a4320' },
  { id: 'silver', color: '#a9b4c2', light: '#eef2f7', dark: '#5d6876' },
  { id: 'gold', color: '#e9b334', light: '#ffe8a3', dark: '#8f6410' },
  { id: 'platinum', color: '#3ccfc4', light: '#b6fff6', dark: '#11746e' },
  { id: 'diamond', color: '#4b8ef7', light: '#bcd8ff', dark: '#1d3f9e' },
  { id: 'champion', color: '#a463f5', light: '#e2c8ff', dark: '#56219c' },
  { id: 'grand-champion', color: '#e5484d', light: '#ffc2c4', dark: '#8c1b22' },
  { id: 'supersonic-legend', color: '#f4f1ff', light: '#ffffff', dark: '#7c6cf0' },
];

const UNRANKED_COLOR = '#8a94a3';
const SHIELD = 'M100 8 L184 38 L174 138 Q162 186 100 214 Q38 186 26 138 L16 38 Z';
const INNER = 'M100 26 L166 50 L158 132 Q148 170 100 193 Q52 170 42 132 L34 50 Z';

function starPoints(points: number, outer: number, inner: number): string {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = ((-90 + (i * 180) / points) * Math.PI) / 180;
    coords.push(`${(100 + radius * Math.cos(angle)).toFixed(1)},${(104 + radius * Math.sin(angle)).toFixed(1)}`);
  }
  return coords.join(' ');
}

function crownPoints(points: number): string {
  const left = 58;
  const right = 142;
  const base = 132;
  const step = (right - left) / (points - 1);
  const tips = Array.from({ length: points }, (_, i) => `${(left + i * step).toFixed(1)},${i % 2 === 0 ? 70 : 96}`);
  const valleys = Array.from({ length: points - 1 }, (_, i) => `${(left + (i + 0.5) * step).toFixed(1)},108`);
  const outline = tips.flatMap((tip, i) => (valleys[i] ? [tip, valleys[i]] : [tip]));
  return [`${left},${base}`, ...outline, `${right},${base}`].join(' ');
}

function resolveTier(tier: number): { group: RankPalette | null; step: number | null } {
  if (tier === 22) return { group: GROUPS[GROUPS.length - 1], step: null };
  if (Number.isInteger(tier) && tier >= 1 && tier <= 21) {
    return { group: GROUPS[Math.floor((tier - 1) / 3)], step: ((tier - 1) % 3) + 1 };
  }
  return { group: null, step: null };
}

export function RankBadge({ tier, size = 40 }: { tier: number; size?: number }) {
  const uid = useId().replace(/:/g, '');
  const { group, step } = resolveTier(tier);
  const height = Math.round((size * 222) / 200);
  const shellId = `shell-${uid}`;
  const coreId = `core-${uid}`;
  const gemId = `gem-${uid}`;
  const legendId = `legend-${uid}`;

  if (!group) {
    return (
      <svg width={size} height={height} viewBox="0 0 200 222" className="shrink-0" aria-hidden>
        <defs>
          <linearGradient id={coreId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4b5361" stopOpacity="0.55" />
            <stop offset="1" stopColor="#0d1420" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        <path d={SHIELD} fill={`url(#${coreId})`} stroke={UNRANKED_COLOR} strokeWidth="6" strokeDasharray="14 10" strokeLinejoin="round" />
        <circle cx="100" cy="104" r="26" fill="none" stroke={UNRANKED_COLOR} strokeWidth="6" />
        <line x1="82" y1="122" x2="118" y2="86" stroke={UNRANKED_COLOR} strokeWidth="6" strokeLinecap="round" />
      </svg>
    );
  }

  const gemFill = `url(#${gemId})`;
  const emblemStroke = { stroke: '#ffffff', strokeOpacity: 0.85, strokeWidth: 4, strokeLinejoin: 'round' as const };
  const pipPositions = step ? Array.from({ length: step }, (_, i) => 100 - ((step - 1) * 28) / 2 + i * 28) : [];

  return (
    <svg width={size} height={height} viewBox="0 0 200 222" className="shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]" aria-hidden>
      <defs>
        <linearGradient id={shellId} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor={group.light} />
          <stop offset="0.45" stopColor={group.color} />
          <stop offset="1" stopColor={group.dark} />
        </linearGradient>
        <linearGradient id={coreId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={group.dark} stopOpacity="0.55" />
          <stop offset="1" stopColor="#0d1420" stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id={gemId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor={group.light} />
          <stop offset="1" stopColor={group.color} />
        </linearGradient>
        <linearGradient id={legendId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7cf3ff" />
          <stop offset="0.5" stopColor="#b892ff" />
          <stop offset="1" stopColor="#ff8ad8" />
        </linearGradient>
      </defs>

      <path d={SHIELD} fill={`url(#${shellId})`} stroke="#ffffff" strokeOpacity="0.9" strokeWidth="5" strokeLinejoin="round" />
      <path d={INNER} fill={`url(#${coreId})`} />

      {group.id === 'bronze' && <circle cx="100" cy="104" r="30" fill={gemFill} {...emblemStroke} />}
      {group.id === 'silver' && <polygon points="100,70 134,128 66,128" fill={gemFill} {...emblemStroke} />}
      {group.id === 'gold' && <polygon points={starPoints(4, 42, 15)} fill={gemFill} {...emblemStroke} />}
      {group.id === 'platinum' && (
        <>
          <polygon points="100,62 136,104 100,146 64,104" fill={gemFill} {...emblemStroke} />
          <polyline points="64,104 136,104" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3" />
        </>
      )}
      {group.id === 'diamond' && (
        <>
          <polygon points="72,78 128,78 146,100 100,150 54,100" fill={gemFill} {...emblemStroke} />
          <polyline points="54,100 146,100" fill="none" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="3" />
          <polyline points="86,78 78,100 100,150 122,100 114,78" fill="none" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="3" />
        </>
      )}
      {group.id === 'champion' && (
        <>
          <polygon points={crownPoints(5)} fill={gemFill} {...emblemStroke} />
          <rect x="58" y="134" width="84" height="12" rx="4" fill={gemFill} {...emblemStroke} />
        </>
      )}
      {group.id === 'grand-champion' && (
        <>
          <polygon points={crownPoints(7)} fill={gemFill} {...emblemStroke} />
          <rect x="58" y="134" width="84" height="12" rx="4" fill={gemFill} {...emblemStroke} />
          <path d="M40 150 Q30 112 48 80" fill="none" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="5" strokeLinecap="round" />
          <path d="M160 150 Q170 112 152 80" fill="none" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="5" strokeLinecap="round" />
        </>
      )}
      {group.id === 'supersonic-legend' && (
        <>
          <polygon points={starPoints(8, 54, 24)} fill={`url(#${legendId})`} {...emblemStroke} />
          <circle cx="100" cy="104" r="14" fill="#ffffff" />
        </>
      )}

      {pipPositions.map((x) => (
        <polyline
          key={x}
          points={`${x - 10},160 ${x},171 ${x + 10},160`}
          fill="none"
          stroke="#ffffff"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
