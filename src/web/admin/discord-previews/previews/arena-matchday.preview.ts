import { DEFAULT_REWARDS } from '../../../../features/arena/arena.rules';
import type { ArenaEditionRecord, ArenaReplayPost } from '../../../../features/arena/arena.ports';
import { ARENA_DISCIPLINES } from '../../../../features/arena/disciplines';
import type { ArenaMatch, FormatConfig } from '../../../../features/arena/formats/format.types';
import { planFormat } from '../../../../features/arena/formats/phases';
import { drawFormat } from '../../../../features/arena/formats/tournament';
import { calendarMessages, hiddenReplayPage, matchDays, publicViewer, REVEAL_DELAY_MS, revealedReplayPage } from '../../../../features/arena/services/arena-matchday.views';
import { defineDiscordPreview } from '../discord-preview';
import { CORDEE, LYRA, MAX, NEVE } from '../samples';

const FORMAT: FormatConfig = { phases: [{ kind: 'league', legs: 1, qualifiers: 0, bestOf: 1 }], tiebreaks: ['game-diff'] };
const PLAYED_DAYS = 2;
const DAY_MS = 86_400_000;

function played(match: ArenaMatch): ArenaMatch {
  const homeWins = (match.round + match.slot) % 2 === 0;
  const score: [number, number] = homeWins ? [3, 1 + (match.slot % 2)] : [match.slot, match.slot + 2];
  return { ...match, winner: homeWins ? 'a' : 'b', wins: homeWins ? [1, 0] : [0, 1], games: [{ index: 0, score, overtime: match.slot === 3 }] };
}

function sampleLeagueEdition(now: Date): ArenaEditionRecord {
  const entrants = [
    { id: LYRA, name: 'Lyra', isBot: false, profile: null },
    { id: MAX, name: 'Sherpa_Max', isBot: false, profile: null },
    { id: NEVE, name: 'Névé', isBot: false, profile: null },
    { id: CORDEE, name: 'Cordée', isBot: false, profile: null },
    ...['Tempête Blanche', 'Lynx des Cimes', 'Dahu Furtif', 'Grand Couloir'].map((name, index) => ({ id: `bot-${index + 1}`, name, isBot: true, profile: null })),
  ];
  const firstDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (PLAYED_DAYS - 1), 20);
  const steps = planFormat(FORMAT, entrants.length).reduce((total, plan) => total + plan.steps, 0);
  const rounds = Array.from({ length: steps }, (_, index) => ({ index, resolvesAt: new Date(firstDay + index * DAY_MS), resolved: index < PLAYED_DAYS }));
  return {
    id: 'apercu-journee',
    discipline: ARENA_DISCIPLINES[0].id,
    number: 4,
    status: 'running',
    startsAt: rounds[0].resolvesAt,
    size: entrants.length,
    fillBots: true,
    matchHours: [21],
    format: FORMAT,
    settings: {},
    rewards: DEFAULT_REWARDS,
    registrations: entrants.filter(entrant => !entrant.isBot),
    entrants,
    matches: drawFormat(FORMAT, entrants.map(entrant => entrant.id)).map(match => (match.step < PLAYED_DAYS ? played(match) : match)),
    rounds,
    awardsAt: null,
    rewardsPaidAt: null,
    finishedAt: null,
    createdAt: rounds[0].resolvesAt,
    engineVersion: 1,
    revision: 1,
  };
}

const postsFor = (matches: readonly ArenaMatch[], postedAt: Date, revealed: boolean): ArenaReplayPost[] =>
  matches.map(match => ({
    matchId: match.id,
    channelId: 'apercu',
    messageId: `apercu-${match.step}`,
    postedAt,
    revealAt: new Date(postedAt.getTime() + REVEAL_DELAY_MS),
    revealedAt: revealed ? new Date(postedAt.getTime() + REVEAL_DELAY_MS) : null,
  }));

export default defineDiscordPreview({
  id: 'arene-journee',
  label: 'Journée de l’Arène',
  location: 'Salon infos de l’édition (ou salon des annonces)',
  trigger: 'Fin de journée : replays du jour, programme du lendemain, scores publics 24 h plus tard',
  banner: null,
  build: async ({ now }) => {
    const edition = sampleLeagueEdition(now);
    const discipline = ARENA_DISCIPLINES[0];
    const days = matchDays(edition);
    const [previous, today] = days.slice(PLAYED_DAYS - 2, PLAYED_DAYS);
    const matchesOf = (day: (typeof days)[number]) => edition.matches.filter(match => day.steps.includes(match.step) && !match.bye);
    const posts = [...postsFor(matchesOf(previous), previous.startsAt, true), ...postsFor(matchesOf(today), today.startsAt, false)];
    const viewer = publicViewer(edition, posts, today.startsAt);
    const revealAt = new Date(today.startsAt.getTime() + REVEAL_DELAY_MS);
    return [
      { components: hiddenReplayPage(edition, discipline, matchesOf(today), viewer, revealAt) },
      ...calendarMessages(edition, discipline, days[PLAYED_DAYS], viewer).map(components => ({ components })),
      { components: revealedReplayPage(edition, discipline, matchesOf(today)) },
    ];
  },
});
