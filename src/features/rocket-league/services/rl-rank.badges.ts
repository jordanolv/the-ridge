import { RANK_GROUPS, RankGroup, UNRANKED_COLOR, tierInfo } from './rank.rules';

const SHIELD = 'M100 8 L184 38 L174 138 Q162 186 100 214 Q38 186 26 138 L16 38 Z';
const INNER = 'M100 26 L166 50 L158 132 Q148 170 100 193 Q52 170 42 132 L34 50 Z';

function star(points: number, outer: number, inner: number, cx = 100, cy = 104, rotation = -90): string {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = ((rotation + (i * 180) / points) * Math.PI) / 180;
    coords.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`);
  }
  return coords.join(' ');
}

function crown(points: number): string {
  const left = 58;
  const right = 142;
  const base = 132;
  const step = (right - left) / (points - 1);
  const tips = Array.from({ length: points }, (_, i) => `${(left + i * step).toFixed(1)},${i % 2 === 0 ? 70 : 96}`);
  const valleys = Array.from({ length: points - 1 }, (_, i) => `${(left + (i + 0.5) * step).toFixed(1)},${108}`);
  const outline = tips.flatMap((tip, i) => (valleys[i] ? [tip, valleys[i]] : [tip]));
  return [`${left},${base}`, ...outline, `${right},${base}`].join(' ');
}

function emblem(group: RankGroup): string {
  const fill = 'url(#gem)';
  const stroke = 'stroke="#ffffff" stroke-opacity="0.85" stroke-width="4" stroke-linejoin="round"';
  switch (group.id) {
    case 'bronze':
      return `<circle cx="100" cy="104" r="30" fill="${fill}" ${stroke}/>`;
    case 'silver':
      return `<polygon points="100,70 134,128 66,128" fill="${fill}" ${stroke}/>`;
    case 'gold':
      return `<polygon points="${star(4, 42, 15)}" fill="${fill}" ${stroke}/>`;
    case 'platinum':
      return `<polygon points="100,62 136,104 100,146 64,104" fill="${fill}" ${stroke}/><polyline points="64,104 136,104" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="3"/>`;
    case 'diamond':
      return `<polygon points="72,78 128,78 146,100 100,150 54,100" fill="${fill}" ${stroke}/>`
        + '<polyline points="54,100 146,100" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="3"/>'
        + '<polyline points="86,78 78,100 100,150 122,100 114,78" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="3"/>';
    case 'champion':
      return `<polygon points="${crown(5)}" fill="${fill}" ${stroke}/><rect x="58" y="134" width="84" height="12" rx="4" fill="${fill}" ${stroke}/>`;
    case 'grand-champion':
      return `<polygon points="${crown(7)}" fill="${fill}" ${stroke}/><rect x="58" y="134" width="84" height="12" rx="4" fill="${fill}" ${stroke}/>`
        + '<path d="M40 150 Q30 112 48 80" fill="none" stroke="#ffffff" stroke-opacity="0.8" stroke-width="5" stroke-linecap="round"/>'
        + '<path d="M160 150 Q170 112 152 80" fill="none" stroke="#ffffff" stroke-opacity="0.8" stroke-width="5" stroke-linecap="round"/>';
    case 'supersonic-legend':
      return `<polygon points="${star(8, 54, 24)}" fill="url(#legend)" ${stroke}/><circle cx="100" cy="104" r="14" fill="#ffffff"/>`;
  }
}

function pips(step: number | null): string {
  if (!step) return '';
  const spacing = 28;
  const start = 100 - ((step - 1) * spacing) / 2;
  return Array.from({ length: step }, (_, i) => {
    const x = start + i * spacing;
    return `<polyline points="${x - 10},160 ${x},171 ${x + 10},160" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');
}

function gradients(light: string, color: string, dark: string): string {
  return '<defs>'
    + `<linearGradient id="shell" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="0.45" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`
    + `<linearGradient id="core" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dark}" stop-opacity="0.55"/><stop offset="1" stop-color="#0d1420" stop-opacity="0.75"/></linearGradient>`
    + `<linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="${light}"/><stop offset="1" stop-color="${color}"/></linearGradient>`
    + '<linearGradient id="legend" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cf3ff"/><stop offset="0.5" stop-color="#b892ff"/><stop offset="1" stop-color="#ff8ad8"/></linearGradient>'
    + '</defs>';
}

function svg(body: string): Buffer {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="222" viewBox="0 0 200 222">${body}</svg>`);
}

function rankedBadge(group: RankGroup, step: number | null): Buffer {
  return svg(gradients(group.light, group.color, group.dark)
    + `<path d="${SHIELD}" fill="url(#shell)" stroke="#ffffff" stroke-opacity="0.9" stroke-width="5" stroke-linejoin="round"/>`
    + `<path d="${INNER}" fill="url(#core)"/>`
    + emblem(group)
    + pips(step));
}

function unrankedBadge(): Buffer {
  return svg(gradients('#c3cad4', UNRANKED_COLOR, '#4b5361')
    + `<path d="${SHIELD}" fill="url(#core)" stroke="${UNRANKED_COLOR}" stroke-width="5" stroke-dasharray="14 10" stroke-linejoin="round"/>`
    + `<circle cx="100" cy="104" r="26" fill="none" stroke="${UNRANKED_COLOR}" stroke-width="6"/>`
    + `<line x1="82" y1="122" x2="118" y2="86" stroke="${UNRANKED_COLOR}" stroke-width="6" stroke-linecap="round"/>`);
}

const cache = new Map<string, Buffer>();

export function rankBadge(tier: number): Buffer {
  const info = tierInfo(tier);
  const key = info.group ? `${info.group.id}:${info.step ?? 0}` : 'unranked';
  let badge = cache.get(key);
  if (!badge) {
    badge = info.group ? rankedBadge(info.group, info.step) : unrankedBadge();
    cache.set(key, badge);
  }
  return badge;
}

export const ALL_BADGE_TIERS = [0, ...RANK_GROUPS.flatMap((_, g) => (g === RANK_GROUPS.length - 1 ? [22] : [g * 3 + 1, g * 3 + 2, g * 3 + 3]))];
