import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LeaderboardView, MemberProfile, PlaylistRank, PodiumView, RankCardView } from '../rl-ranks.types';

const logo = () => readFileSync(path.join(process.cwd(), 'assets', 'profile-card', 'logo.png'));

export const sampleMember = (id: string, name: string, withAvatar = true): MemberProfile => ({ discordId: id, name, avatar: withAvatar ? logo() : null });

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
