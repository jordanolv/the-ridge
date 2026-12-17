import type {
  ProfileChallenge,
  ProfileChallenges,
  ProfileLevel,
  ProfileRocketLeague,
  ProfileTournament,
  ProfileTournaments,
} from '../overlay.types';
import type { TournamentSource } from './overlay-cards';
import { ago, parisWhen } from './overlay-labels';

export const PROFILE_TOURNAMENTS = 3;

export interface LevelSource {
  level: number;
  xp: number;
  xpRequired: number;
  percent: number;
}

export function profileLevel(progress: LevelSource | null): ProfileLevel {
  if (!progress) return { progress: null };
  return {
    progress: {
      level: Math.floor(progress.level),
      xp: Math.floor(progress.xp),
      xpRequired: Math.floor(progress.xpRequired),
      percent: Math.round(progress.percent * 100) / 100,
    },
  };
}

export interface RankSource {
  playlist: string;
  rank: string;
  mmr: number;
}

export interface MemberRanksSource {
  epicName: string;
  ranks: RankSource[];
  takenAtS: number | null;
}

export function profileRocketLeague(source: MemberRanksSource | null, now: Date): ProfileRocketLeague {
  if (!source) return { epicName: null, ranks: [], updated: null };
  return {
    epicName: source.epicName,
    ranks: source.ranks,
    updated: source.takenAtS === null || source.ranks.length === 0 ? null : `Relevé ${ago(source.takenAtS * 1000, now.getTime())}`,
  };
}

export interface ProofSource {
  challengeId: string;
  status: string;
  day: string;
  postedAt: Date;
}

export interface MemberChallengeSource {
  id: string;
  title: string;
}

function shortDay(day: string): string {
  const [, month, date] = day.split('-');
  return month && date ? `${date}/${month}` : day;
}

function proofLabel(proof: ProofSource): string {
  const day = shortDay(proof.day);
  switch (proof.status) {
    case 'pending':
    case 'validating':
      return `Preuve du ${day} en attente de revue`;
    case 'validated':
      return `Dernière preuve validée : ${day}`;
    case 'refused':
      return `Preuve du ${day} refusée`;
    default:
      return `Preuve du ${day} non comptée`;
  }
}

export function profileChallenges(challenges: MemberChallengeSource[], proofs: ProofSource[]): ProfileChallenges {
  const summaries: ProfileChallenge[] = challenges.map(challenge => {
    const mine = proofs.filter(proof => proof.challengeId === challenge.id);
    const last = mine.reduce<ProofSource | null>((latest, proof) => (!latest || proof.postedAt > latest.postedAt ? proof : latest), null);
    return {
      title: challenge.title,
      validated: mine.filter(proof => proof.status === 'validated').length,
      last: last ? proofLabel(last) : null,
    };
  });
  return { challenges: summaries };
}

const fromEpoch = (seconds: number) => new Date(seconds * 1000);

export function profileTournaments(tournaments: TournamentSource[], discordId: string, now: Date): ProfileTournaments {
  const nowS = now.getTime() / 1000;
  const entries = tournaments.flatMap(tournament => {
    const format = `${tournament.teamSize}v${tournament.teamSize}`;
    const rows: (ProfileTournament & { at: number })[] = [];
    if (tournament.participants.includes(discordId) && tournament.startTime > nowS) {
      rows.push({ name: tournament.title, format, when: parisWhen(fromEpoch(tournament.startTime), now), entry: 'Inscrit', at: tournament.startTime });
    }
    const second = tournament.secondChanceTime;
    if (second !== null && second > nowS && tournament.secondChanceParticipants.includes(discordId)) {
      rows.push({ name: tournament.title, format, when: parisWhen(fromEpoch(second), now), entry: 'Inscrit à la seconde chance', at: second });
    }
    return rows;
  });
  return {
    tournaments: entries
      .sort((a, b) => a.at - b.at)
      .slice(0, PROFILE_TOURNAMENTS)
      .map(row => ({ name: row.name, format: row.format, when: row.when, entry: row.entry })),
  };
}
