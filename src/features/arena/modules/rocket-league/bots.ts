import type { ArenaEntrant } from '../../discipline';
import { shuffled, type Rng } from '../../rng';
import { ARCHETYPES, CAR_COLORS, STAT_MAX, STAT_MIN } from './rocket-league.rules';
import { KICKOFF_CAR_BODIES, KICKOFF_DECALS, KICKOFF_STATS, type KickoffProfile, type KickoffStats } from './rocket-league.types';

const BOT_NAMES = [
  'Bouquetin Turbo',
  'Marmotte Volante',
  'Chamois Nitro',
  'Yéti du Garage',
  'Lynx des Cimes',
  'Gypaète Express',
  'Edelweiss Racing',
  'Piolet Rouge',
  'Crampon Fou',
  'Sherpa 3000',
  'Névé Fantôme',
  'Sérac Sauvage',
  'Col du Turbo',
  'Moraine Max',
  'Cairn Runner',
  'Avalanche',
  'Télésiège Pirate',
  'Fondue Rapide',
  'Grand Couloir',
  'Corniche',
  'Brume Matinale',
  'Arête Vive',
  'Raclette Motors',
  'Rimaye',
  'Glacier Bleu',
  'Pic Éclair',
  'Bivouac',
  'Écho des Combes',
  'Mont Chauve',
  'Dahu Furtif',
  'Tempête Blanche',
  'Refuge Nocturne',
];

function jitter(stats: KickoffStats, rng: Rng): KickoffStats {
  const result = { ...stats };
  for (let swap = 0; swap < 2; swap++) {
    const from = rng.pick(KICKOFF_STATS);
    const to = rng.pick(KICKOFF_STATS);
    if (from === to || result[from] <= STAT_MIN || result[to] >= STAT_MAX) continue;
    result[from] -= 1;
    result[to] += 1;
  }
  return result;
}

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

export function makeBots(count: number, rng: Rng): ArenaEntrant<KickoffProfile>[] {
  return shuffled(BOT_NAMES, rng)
    .slice(0, count)
    .map((name, index) => {
      const primary = rng.pick(CAR_COLORS);
      const accent = rng.pick(CAR_COLORS.filter(color => color !== primary));
      return {
        id: `bot:${slug(name)}`,
        name,
        isBot: true,
        profile: {
          stats: jitter(rng.pick(ARCHETYPES).stats, rng),
          car: { body: rng.pick(KICKOFF_CAR_BODIES), primary, accent, decal: KICKOFF_DECALS[(name.length + index) % KICKOFF_DECALS.length] },
        },
      };
    });
}
