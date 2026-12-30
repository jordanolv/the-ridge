import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LeaderboardView, MemberProfile, PlaylistRank, PodiumView, RankCardView } from '../rl-ranks.types';

const avatar = () => readFileSync(path.join(process.cwd(), 'assets', 'profile-card', 'level.png'));

export const sampleMember = (id: string, name: string, withAvatar = true): MemberProfile => ({ discordId: id, name, avatar: withAvatar ? avatar() : null });

const rank = (playlist: PlaylistRank['playlist'], tier: number, division: number, mmr: number, winStreak = 0): PlaylistRank =>
  ({ playlist, tier, division, mmr, matches: 0, winStreak });

export function sampleRankCard(): RankCardView {
  return {
    member: sampleMember('1', 'Jordan'),
    epicName: 'JordzX',
    ranks: [rank('duel', 10, 1, 646, 2), rank('doubles', 14, 3, 1018, 4), rank('standard', 0, 0, 512)],
    totals: { wins: 9537, mvps: 3012 },
  };
}

export function sampleLeaderboard(): LeaderboardView {
  const names = ['Jordan', 'Maëlle', 'Kenzo le très long pseudo', 'Lou', 'Sam'];
  const members = names.map((n, i) => sampleMember(String(i + 1), n, i % 2 === 0));
  const row = (i: number, r: PlaylistRank) => ({ member: members[i], epicName: `${members[i].name.split(' ')[0]}RL`, rank: r });
  return {
    linkedCount: 7,
    playlists: [
      { playlist: 'duel', rows: [row(0, rank('duel', 22, 0, 1890)), row(1, rank('duel', 17, 2, 1265)), row(3, rank('duel', 9, 0, 760))] },
      { playlist: 'doubles', rows: [row(1, rank('doubles', 19, 3, 1530)), row(2, rank('doubles', 14, 1, 1010)), row(0, rank('doubles', 12, 3, 905)), row(3, rank('doubles', 7, 0, 575)), row(4, rank('doubles', 2, 1, 260))] },
      { playlist: 'standard', rows: [] },
    ],
  };
}

export function samplePodium(test = false): PodiumView {
  const members = new Map(['Jordan', 'Maëlle', 'Kenzo', 'Lou', 'Sam'].map((n, i) => [String(i + 1), sampleMember(String(i + 1), n, i !== 2)]));
  const entry = (id: string, value: number, reward: number, detail: string | null = null, alreadyRewarded = false) =>
    ({ discordId: id, epicName: `${members.get(id)?.name}RL`, value, detail, reward, alreadyRewarded });
  return {
    test,
    members,
    podium: {
      week: '2026-W51', fromS: Date.UTC(2026, 11, 7, 9) / 1000, toS: Date.UTC(2026, 11, 14, 9) / 1000, participants: 6,
      categories: [
        { category: 'wins', entries: [entry('1', 42, 0, null, true), entry('2', 31, 10), entry('4', 12, 5)] },
        { category: 'mmr', entries: [entry('1', 87, 30, 'Doubles'), entry('3', 54, 20, 'Duel')] },
        { category: 'mvp', entries: [] },
      ],
    },
  };
}

const LONG_NAME = 'Le_Plus_Long_Pseudo_Du_Refuge_42';
const LONG_EPIC = 'UnPseudoEpicVraimentTrèsLong_2026';

export function longRankCard(): RankCardView {
  return {
    member: sampleMember('1', LONG_NAME),
    epicName: LONG_EPIC,
    ranks: [rank('duel', 22, 0, 2345, 12), rank('doubles', 21, 3, 1987, 0), rank('standard', 19, 2, 1654, 3)],
    totals: { wins: 123_456, mvps: 98_765 },
  };
}

export function emptyRankCard(): RankCardView {
  return { member: sampleMember('1', 'nouveau', false), epicName: 'nouveau', ranks: [], totals: { wins: null, mvps: null } };
}

export function longLeaderboard(): LeaderboardView {
  const names = [LONG_NAME, 'Maëlle la grimpeuse des Écrins', 'Kenzo le très long pseudo', 'Lou', 'Sam'];
  const members = names.map((n, i) => sampleMember(String(i + 1), n, i % 2 === 0));
  const row = (i: number, r: PlaylistRank) => ({ member: members[i], epicName: i === 0 ? LONG_EPIC : `${members[i].name.split(' ')[0]}RL`, rank: r });
  return {
    linkedCount: 1234,
    playlists: [
      { playlist: 'duel', rows: members.map((_, i) => row(i, rank('duel', 22 - i * 3, i % 4, 2345 - i * 210))) },
      { playlist: 'doubles', rows: members.map((_, i) => row(4 - i, rank('doubles', 21 - i * 4, 3, 1999 - i * 300))) },
      { playlist: 'standard', rows: [row(0, rank('standard', 22, 0, 2001))] },
    ],
  };
}

export function emptyLeaderboard(): LeaderboardView {
  return { linkedCount: 0, playlists: sampleLeaderboard().playlists.map((p) => ({ ...p, rows: [] })) };
}

export function longPodium(): PodiumView {
  const members = new Map([LONG_NAME, 'Maëlle la grimpeuse des Écrins', 'Kenzo'].map((n, i) => [String(i + 1), sampleMember(String(i + 1), n, i !== 2)]));
  const entry = (id: string, value: number, reward: number, detail: string | null = null) =>
    ({ discordId: id, epicName: id === '1' ? LONG_EPIC : `${members.get(id)?.name}RL`, value, detail, reward, alreadyRewarded: false });
  return {
    test: false,
    members,
    podium: {
      week: '2026-W52', fromS: Date.UTC(2026, 11, 21, 9) / 1000, toS: Date.UTC(2026, 11, 28, 9) / 1000, participants: 1234,
      categories: [
        { category: 'wins', entries: [entry('1', 12_345, 30), entry('2', 9876, 20), entry('3', 5432, 10)] },
        { category: 'mmr', entries: [entry('2', 1234, 30, 'Doubles · Grand Champion III')] },
        { category: 'mvp', entries: [entry('3', 87, 30), entry('1', 76, 20), entry('2', 65, 10)] },
      ],
    },
  };
}

export function emptyPodium(): PodiumView {
  const podium = samplePodium();
  return { ...podium, members: new Map(), podium: { ...podium.podium, participants: 0, categories: podium.podium.categories.map((c) => ({ ...c, entries: [] })) } };
}
