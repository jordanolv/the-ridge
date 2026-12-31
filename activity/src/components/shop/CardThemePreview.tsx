import { useId } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { CardThemeOffer } from './card-theme-shop';

const SKY_FACETS: readonly { points: string; opacity: number }[] = [
  { points: '11,359 6,191 -28,195', opacity: 0.2 },
  { points: '220,352 135,88 84,110', opacity: 0.22 },
  { points: '438,161 410,-27 347,-5', opacity: 0.09 },
  { points: '229,30 429,277 481,224', opacity: 0.19 },
  { points: '355,272 583,166 553,116', opacity: 0.28 },
  { points: '101,-20 254,234 288,209', opacity: 0.15 },
  { points: '235,246 222,-73 165,-66', opacity: 0.27 },
  { points: '131,27 -85,113 -60,160', opacity: 0.12 },
  { points: '322,-24 179,110 208,136', opacity: 0.17 },
  { points: '65,227 277,107 258,77', opacity: 0.18 },
  { points: '555,194 308,159 307,214', opacity: 0.23 },
  { points: '56,26 249,239 300,179', opacity: 0.26 },
  { points: '249,-35 360,141 406,103', opacity: 0.28 },
  { points: '274,235 479,72 455,46', opacity: 0.13 },
  { points: '123,267 250,296 251,243', opacity: 0.28 },
  { points: '299,228 301,340 375,310', opacity: 0.29 },
  { points: '262,125 286,287 320,278', opacity: 0.2 },
];

const PANEL_FILL = 'rgba(52, 59, 71, 0.72)';
const PANEL_STROKE = 'rgba(255, 255, 255, 0.22)';

function clampName(displayName: string, max = 16): string {
  const trimmed = displayName.trim() || 'Grimpeur';
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function Design2026Miniature({ displayName }: { displayName: string }) {
  const uid = useId();
  const skyId = `${uid}-sky`;
  const levelBarId = `${uid}-lvl`;
  const mountainBarId = `${uid}-mtn`;
  const chartAreaId = `${uid}-area`;
  const safeName = clampName(displayName);
  const initial = safeName.charAt(0).toUpperCase();

  return (
    <svg
      viewBox="0 0 500 300"
      role="img"
      aria-label={`Aperçu du Design 2026 pour ${safeName}`}
      className="block aspect-[5/3] w-full rounded-lg border border-white/20 shadow-md"
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a9d8f5" />
          <stop offset="50%" stopColor="#d4e7f5" />
          <stop offset="100%" stopColor="#9fc9ec" />
        </linearGradient>
        <linearGradient id={levelBarId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f7971e" />
          <stop offset="100%" stopColor="#ffd200" />
        </linearGradient>
        <linearGradient id={mountainBarId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#36E0BE" />
          <stop offset="100%" stopColor="#4facfe" />
        </linearGradient>
        <linearGradient id={chartAreaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6EA9C3" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#6EA9C3" stopOpacity="0.04" />
        </linearGradient>
      </defs>

      <rect width="500" height="300" fill={`url(#${skyId})`} />
      {SKY_FACETS.map((facet, index) => (
        <polygon key={index} points={facet.points} fill="#ffffff" fillOpacity={facet.opacity} />
      ))}

      <rect x="9.5" y="9.5" width="296" height="110.5" rx="6" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
      <g>
        <rect x="84" y="34" width="48" height="12" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" />
        <circle cx="91" cy="40" r="2.2" fill="#f97316" />
        <text x="97" y="42.4" fill="rgba(255,255,255,0.88)" fontSize="6.4" fontWeight="600">Campeur</text>

        <rect x="137" y="34" width="42" height="12" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" />
        <circle cx="144" cy="40" r="2.2" fill="#facc15" />
        <text x="150" y="42.4" fill="rgba(255,255,255,0.88)" fontSize="6.4" fontWeight="600">Podium</text>

        <rect x="184" y="34" width="46" height="12" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" />
        <circle cx="191" cy="40" r="2.2" fill="#cbd5e1" />
        <text x="197" y="42.4" fill="rgba(255,255,255,0.88)" fontSize="6.4" fontWeight="600">Membre</text>
      </g>

      <g>
        <text x="30" y="95" fill="rgba(255,255,255,0.72)" fontSize="7.2" fontWeight="600">Niveau</text>
        <text x="149" y="95" textAnchor="end" fill="#ffffff" fontSize="7.8" fontWeight="700">42</text>
        <rect x="30" y="100" width="119" height="9" rx="4.5" fill="rgba(255,255,255,0.18)" />
        <rect x="30" y="100" width="76" height="9" rx="4.5" fill={`url(#${levelBarId})`} />

        <text x="165" y="95" fill="rgba(255,255,255,0.72)" fontSize="7.2" fontWeight="600">Montagnes</text>
        <text x="284" y="95" textAnchor="end" fill="#ffffff" fontSize="7.8" fontWeight="700">142 / 289</text>
        <rect x="165" y="100" width="119" height="9" rx="4.5" fill="rgba(255,255,255,0.18)" />
        <rect x="165" y="100" width="58" height="9" rx="4.5" fill={`url(#${mountainBarId})`} />
      </g>

      <rect x="9.5" y="127" width="296" height="165" rx="6" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
      <g>
        <path
          d="M 32 232 C 52 212 72 174 114 162 C 156 150 198 152 240 160 C 260 164 274 176 282 186 L 282 262 L 32 262 Z"
          fill="rgba(255,255,255,0.06)"
        />
        <path
          d="M 32 232 C 52 212 72 174 114 162 C 156 150 198 152 240 160 C 260 164 274 176 282 186"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.2"
        />
        <path
          d="M 32 197 C 50 197 62 218 74 218 C 88 218 100 236 116 236 C 132 236 144 248 158 248 C 174 248 186 251 200 251 C 216 251 228 244 242 244 C 258 244 268 231 282 231 L 282 262 L 32 262 Z"
          fill={`url(#${chartAreaId})`}
        />
        <path
          d="M 32 197 C 50 197 62 218 74 218 C 88 218 100 236 116 236 C 132 236 144 248 158 248 C 174 248 186 251 200 251 C 216 251 228 244 242 244 C 258 244 268 231 282 231"
          fill="none"
          stroke="#6EA9C3"
          strokeWidth="1.8"
        />
        {[
          [32, 197],
          [74, 218],
          [116, 236],
          [158, 248],
          [200, 251],
          [242, 244],
          [282, 231],
        ].map(([cx, cy], index) => (
          <circle key={index} cx={cx} cy={cy} r="2.2" fill="#6EA9C3" />
        ))}
        <circle cx="38" cy="279" r="2.2" fill="#6EA9C3" />
        <text x="44" y="281.5" fill="#6EA9C3" fontSize="7.2" fontWeight="700">Cette semaine</text>
        <circle cx="206" cy="279" r="2.2" fill="rgba(255,255,255,0.4)" />
        <text x="212" y="281.5" fill="rgba(255,255,255,0.52)" fontSize="7.2" fontWeight="700">Semaine préc.</text>
      </g>

      <rect x="315" y="9.5" width="175.5" height="110.5" rx="6" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
      <g>
        <circle cx="403" cy="48" r="26" fill="#5865F2" />
        <text x="403" y="56" textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="800">
          {initial}
        </text>
        <text x="403" y="92" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="800">
          {safeName}
        </text>
        <text x="403" y="106" textAnchor="middle" fill="rgba(255,255,255,0.72)" fontSize="7" fontWeight="600">
          Ancienne DA · /me &amp; /rl
        </text>
      </g>

      {[
        { y: 127, dot: '#f59e0b', label: 'RidgeCoin', value: '1 250' },
        { y: 170.5, dot: '#38bdf8', label: 'Niveaux', value: '42' },
        { y: 214, dot: '#4ade80', label: 'Messages', value: '8 431' },
        { y: 257.5, dot: '#f87171', label: 'Temps Voc', value: '312h' },
      ].map(tile => (
        <g key={tile.label}>
          <rect x="315" y={tile.y} width="80" height="34.5" rx="5.5" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
          <circle cx="329" cy={tile.y + 17.5} r="5.5" fill={tile.dot} fillOpacity="0.88" />
          <text x="340" y={tile.y + 14.5} fill="rgba(255,255,255,0.68)" fontSize="6.4" fontWeight="600">{tile.label}</text>
          <text x="340" y={tile.y + 25.5} fill="#ffffff" fontSize="9.5" fontWeight="800">{tile.value}</text>
        </g>
      ))}

      {[
        { y: 127, dot: '#fb7185', label: 'Anniversaire', value: '21/03' },
        { y: 170.5, dot: '#60a5fa', label: 'Ici depuis', value: '2023' },
      ].map(tile => (
        <g key={tile.label}>
          <rect x="405" y={tile.y} width="85.5" height="34.5" rx="5.5" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
          <circle cx="418" cy={tile.y + 17.5} r="5.2" fill={tile.dot} fillOpacity="0.88" />
          <text x="429" y={tile.y + 14.5} fill="rgba(255,255,255,0.68)" fontSize="6.4" fontWeight="600">{tile.label}</text>
          <text x="429" y={tile.y + 25.5} fill="#ffffff" fontSize="9.2" fontWeight="800">{tile.value}</text>
        </g>
      ))}

      <rect x="405" y="214" width="85.5" height="78" rx="5.5" fill={PANEL_FILL} stroke={PANEL_STROKE} strokeWidth="0.9" />
      <g transform="translate(418 232) scale(0.09)">
        <path
          fill="#ffffff"
          d="M 285 10 L 160 175 L 142 155 L 10 335 L 165 235 L 142 325 L 295 195 L 260 158 L 292 124 L 292 58 L 400 192 L 365 192 L 465 316 L 430 235 L 458 212 Z M 512 162 L 480 202 L 512 198 L 542 278 L 555 262 L 660 328 L 512 162 Z"
        />
      </g>
    </svg>
  );
}

function GenericThemeMiniature({ offer, displayName }: { offer: CardThemeOffer; displayName: string }) {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const safeName = clampName(displayName);

  return (
    <svg
      viewBox="0 0 500 300"
      role="img"
      aria-label={`Aperçu du design ${offer.label} pour ${safeName}`}
      className="block aspect-[5/3] w-full rounded-lg border border-white/15 shadow-md"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={offer.color} stopOpacity="0.45" />
          <stop offset="55%" stopColor="#121b2a" />
          <stop offset="100%" stopColor="#090f19" />
        </linearGradient>
      </defs>
      <rect width="500" height="300" fill={`url(#${bgId})`} />
      <rect x="20" y="20" width="460" height="86" rx="10" fill="rgba(12, 18, 28, 0.72)" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
      <text x="40" y="54" fill={offer.color} fontSize="11" fontWeight="700" letterSpacing="1.6">
        CARTE /ME · {offer.label.toUpperCase()}
      </text>
      <text x="40" y="84" fill="#ffffff" fontSize="22" fontWeight="800">
        {safeName}
      </text>
      {[0, 1, 2].map(index => (
        <g key={index} transform={`translate(${20 + index * 158}, 126)`}>
          <rect width="144" height="152" rx="10" fill="rgba(12, 18, 28, 0.68)" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          <rect x="18" y="24" width="64" height="7" rx="3.5" fill="rgba(255,255,255,0.28)" />
          <rect x="18" y="48" width="96" height="12" rx="6" fill={offer.color} fillOpacity="0.85" />
          <rect x="18" y="84" width="108" height="6" rx="3" fill="rgba(255,255,255,0.18)" />
          <rect x="18" y="100" width="84" height="6" rx="3" fill="rgba(255,255,255,0.12)" />
        </g>
      ))}
    </svg>
  );
}

export function CardThemePreview({ offer, user }: { offer: CardThemeOffer; user: ActivityUser }) {
  return (
    <div className="rounded-xl border border-white/10 bg-night-950/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Aperçu du design</p>
        <span className="text-[11px] font-medium text-white/60">
          {offer.label} · /me &amp; /rl
        </span>
      </div>
      {offer.themeId === '2026' ? (
        <Design2026Miniature displayName={user.displayName} />
      ) : (
        <GenericThemeMiniature offer={offer} displayName={user.displayName} />
      )}
    </div>
  );
}
