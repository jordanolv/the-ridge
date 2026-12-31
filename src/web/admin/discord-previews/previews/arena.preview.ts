import { bannerFile } from '../../../../shared/discord/banners';
import { DEFAULT_REWARDS } from '../../../../features/arena/arena.rules';
import type { ArenaEditionRecord } from '../../../../features/arena/arena.ports';
import { ARENA_DISCIPLINES } from '../../../../features/arena/disciplines';
import type { ArenaMatch, FormatConfig } from '../../../../features/arena/formats/format.types';
import { advancePhases, drawFormat, propagate } from '../../../../features/arena/formats/tournament';
import { awardsMessage } from '../../../../features/arena/services/arena-channel.views';
import { defineDiscordPreview } from '../discord-preview';
import { CORDEE, LYRA, MAX } from '../samples';

const FORMAT: FormatConfig = { phases: [{ kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: [] };

function playedOut(format: FormatConfig, entrants: string[]): ArenaMatch[] {
  let matches = drawFormat(format, entrants);
  for (let pass = 0; pass < 8; pass++) {
    const open = matches.filter(match => match.a && match.b && !match.winner);
    if (open.length === 0) break;
    matches = matches.map(match => (open.includes(match) ? { ...match, winner: 'a' as const, wins: [Math.ceil(match.bestOf / 2), 1] as [number, number] } : match));
    matches = advancePhases({ format, entrants, matches: propagate(matches) });
  }
  return matches;
}

export function sampleFinishedEdition(now: Date): ArenaEditionRecord {
  const entrants = [
    { id: LYRA, name: 'Lyra', isBot: false, profile: null },
    { id: MAX, name: 'Sherpa_Max', isBot: false, profile: null },
    { id: CORDEE, name: 'Cordée', isBot: false, profile: null },
    { id: 'bot-1', name: 'Yéti', isBot: true, profile: null },
  ];
  return {
    id: 'apercu',
    discipline: ARENA_DISCIPLINES[0].id,
    number: 12,
    status: 'finished',
    startsAt: new Date(now.getTime() - 3 * 86_400_000),
    size: entrants.length,
    fillBots: true,
    matchHours: [21],
    format: FORMAT,
    settings: {},
    rewards: DEFAULT_REWARDS,
    registrations: entrants.filter(entrant => !entrant.isBot),
    entrants,
    matches: playedOut(FORMAT, entrants.map(entrant => entrant.id)),
    rounds: [],
    awardsAt: now,
    rewardsPaidAt: now,
    finishedAt: now,
    createdAt: now,
    engineVersion: 1,
    revision: 1,
  };
}

export default defineDiscordPreview({
  id: 'arene',
  label: 'Palmarès de l’Arène',
  location: 'Salon infos de l’édition (ou salon des annonces)',
  trigger: 'Fin d’édition, une fois tous les résultats publics',
  banner: 'arene',
  build: async ({ now }) => {
    const banner = bannerFile('arene');
    return [{ components: awardsMessage(sampleFinishedEdition(now), ARENA_DISCIPLINES[0], banner), files: [banner] }];
  },
});
