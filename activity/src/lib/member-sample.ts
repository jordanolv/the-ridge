import type { PartyCard } from '../../../src/features/activity/activity.types';
import type { LeaderboardsSummary, MemberProfileResponse, PartyActionResult, ProfileSummary } from '../../../src/features/activity/profile.types';
import { SAMPLE_HOME, SAMPLE_PARTIES, SAMPLE_STATS } from './sample';

const DAY = 86_400_000;
const ymd = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
const daysSinceMonday = (new Date().getDay() + 6) % 7;

export const SAMPLE_LEADERBOARDS: LeaderboardsSummary = {
  players: SAMPLE_STATS.players,
  boards: SAMPLE_STATS.leaderboards.map(board =>
    board.id === 'streak'
      ? { ...board, entries: board.entries.filter(entry => entry.userId !== SAMPLE_HOME.user.id).map((entry, index) => ({ ...entry, rank: index + 1 })), me: { rank: 23, userId: SAMPLE_HOME.user.id, name: SAMPLE_HOME.user.displayName, value: 12 } }
      : board,
  ),
};

export const SAMPLE_PROFILE: ProfileSummary = {
  user: SAMPLE_HOME.user,
  profile: SAMPLE_HOME.profile,
  peakHunters: SAMPLE_HOME.peakHunters,
  salary: {
    last: { paidAt: Date.now() - (daysSinceMonday + 0.0001) * DAY, points: 41_200, rank: 4, headcount: 27, base: 100, variable: 86, total: 186 },
    threshold: 1800,
    estimate: { amount: 192, rank: 3, qualified: 24 },
  },
  week: { startedOn: ymd(Date.now() - daysSinceMonday * DAY), points: 48_300, lastWeekPoints: 41_200, messages: 214, voiceSeconds: 47_400 },
  streak: { days: 12, since: ymd(Date.now() - 11 * DAY) },
  birthday: { day: 3, month: 3, daysUntil: 75 },
  ranks: {
    players: SAMPLE_LEADERBOARDS.players,
    entries: SAMPLE_LEADERBOARDS.boards.map(board => ({ id: board.id, label: board.label, unit: board.unit, value: board.me?.value ?? 0, rank: board.me?.rank ?? null })),
  },
};

const previewParties = new Map<string, PartyCard>([...SAMPLE_PARTIES.live, ...SAMPLE_PARTIES.upcoming].map(party => [party.id, party]));

function toggled(party: PartyCard, action: 'join' | 'leave'): PartyActionResult {
  const me = { id: SAMPLE_HOME.user.id, name: SAMPLE_HOME.user.displayName };
  if (action === 'join') {
    if (party.joined) return { ok: false, reason: 'already-joined' };
    if (party.participants.length >= party.maxSlots) return { ok: false, reason: 'full' };
    return { ok: true, party: { ...party, joined: true, participants: [...party.participants, me] } };
  }
  if (!party.joined) return { ok: false, reason: 'not-joined' };
  return { ok: true, party: { ...party, joined: false, participants: party.participants.filter(p => p.id !== me.id) } };
}

export function samplePartyAction(partyId: string, action: 'join' | 'leave'): PartyActionResult {
  const party = previewParties.get(partyId);
  if (!party) return { ok: false, reason: 'not-found' };
  const result = toggled(party, action);
  if (result.ok) previewParties.set(partyId, result.party);
  return result;
}

export function sampleMemberProfile(userId: string): MemberProfileResponse {
  const entry = SAMPLE_STATS.leaderboards.flatMap(board => board.entries).find(candidate => candidate.userId === userId);
  if (!entry) return { member: null, notice: 'member-unavailable' };
  const { peakHunters } = SAMPLE_HOME;
  return {
    member: {
      user: { id: userId, username: entry.name.toLowerCase(), displayName: entry.name },
      level: { level: 37, xp: { current: 410, required: 900 } },
      streak: 9,
      collection: {
        owned: Math.min(peakHunters.total, peakHunters.owned + 14),
        total: peakHunters.total,
        byRarity: peakHunters.byRarity.map(rarity => ({ ...rarity, owned: Math.min(rarity.total, rarity.owned + 4) })),
      },
      ranks: {
        players: SAMPLE_STATS.players,
        entries: SAMPLE_STATS.leaderboards.map(board => {
          const mine = board.entries.find(candidate => candidate.userId === userId);
          return { id: board.id, label: board.label, unit: board.unit, value: mine?.value ?? 0, rank: mine?.rank ?? null };
        }),
      },
    },
    notice: null,
  };
}
