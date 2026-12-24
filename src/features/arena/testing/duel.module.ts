import { isRecord } from '../arena.rules';
import type { ArenaGame } from '../arena.types';
import type { ArenaDiscipline } from '../discipline';
import { FORMAT_PRESETS } from '../formats/format.rules';
import { createRng } from '../rng';

export interface DuelProfile {
  power: number;
}

export interface DuelSettings {
  throws: 3 | 5;
}

const THROWS = [3, 5] as const;

const parseSettings = (raw: unknown): DuelSettings | null =>
  isRecord(raw) && THROWS.includes(raw.throws as DuelSettings['throws']) ? { throws: raw.throws as DuelSettings['throws'] } : null;

const parseProfile = (raw: unknown): DuelProfile | null =>
  isRecord(raw) && typeof raw.power === 'number' && Number.isInteger(raw.power) && raw.power >= 1 && raw.power <= 10 ? { power: raw.power } : null;

export const duelDiscipline: ArenaDiscipline<DuelProfile, DuelSettings> = {
  id: 'duel',
  aliases: ['vieux-duel'],
  version: 1,
  view: {
    id: 'duel',
    activity: { view: 'duel', params: {} },
    name: 'Duel',
    emoji: '🎯',
    tagline: 'Module de test : deux lanceurs, le plus précis gagne.',
    participant: { one: 'lanceur', many: 'lanceurs' },
    profileTab: 'Mon lanceur',
    gameLabel: 'Manche',
    statRows: [{ key: 'hits', label: 'Cibles touchées' }],
  },
  accentColor: 0x22c55e,
  channelSlug: 'duel',
  receiptPrefix: 'duel',
  texts: { pitch: 'Choisis ta puissance.', createProfile: 'Créer mon lanceur', open: 'Ouvrir le Duel', awardsFooter: 'Classements dans l’Activity.' },
  leaderboards: [{ key: 'hits', title: 'Meilleur tireur', emoji: '🎯', unit: 'cible' }],
  defaults: { size: 8, format: FORMAT_PRESETS.find(preset => preset.id === 'league')!.format, settings: { throws: 3 } },
  settingFields: [{ key: 'throws', label: 'Lancers par manche', options: THROWS.map(value => ({ value, label: `${value} lancers` })) }],
  enabled: () => true,
  parseSettings,
  readSettings: stored => parseSettings(stored) ?? { throws: 3 },
  describeSettings: settings => [`${settings.throws} lancers par manche`],
  settingsError: 'Nombre de lancers invalide (3 ou 5).',
  parseProfile,
  readProfile: stored => parseProfile(stored) ?? { power: 5 },
  makeBots: (count, rng) => Array.from({ length: count }, (_, index) => ({ id: `bot-${index + 1}`, name: `Bot ${index + 1}`, isBot: true, profile: { power: 1 + Math.floor(rng.next() * 10) } })),
  *simulateMatch(seed, [a, b], { bestOf, settings }) {
    const rng = createRng(seed);
    const wins: [number, number] = [0, 0];
    const games: ArenaGame[] = [];
    const needed = Math.ceil(bestOf / 2);
    while (wins[0] < needed && wins[1] < needed) {
      yield;
      const hits = [a, b].map(entrant => Array.from({ length: settings.throws }, () => rng.chance(entrant.profile.power / 11)).filter(Boolean).length) as [number, number];
      const overtime = hits[0] === hits[1];
      if (overtime) hits[rng.chance(a.profile.power / (a.profile.power + b.profile.power)) ? 0 : 1] += 1;
      wins[hits[0] > hits[1] ? 0 : 1] += 1;
      games.push({ index: games.length, score: hits, overtime, stats: { a: { hits: hits[0] }, b: { hits: hits[1] } } });
    }
    return { wins, winner: wins[0] > wins[1] ? 'a' : 'b', games };
  },
};
