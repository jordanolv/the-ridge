import type {
  RlRegistrationResponse,
  RlTournamentAction,
  RlTournamentCard,
  RocketLeagueSummary,
} from '../../../src/features/activity/rocket-league.types';
import { HttpError, getJson } from './http';
import { createSampleRocketLeague } from './rocket-league-sample';
import { SAMPLE_HOME } from './sample';
import type { Session } from './session';

let previewState: RocketLeagueSummary | null = null;

function previewVariant(): string | undefined {
  const hash = window.location.hash.replace(/^#/, '').trim();
  return hash || undefined;
}

function getPreviewState(): RocketLeagueSummary {
  previewState ??= createSampleRocketLeague(previewVariant());
  return previewState;
}

function applyPreviewRegistration(
  tournament: RlTournamentCard,
  userId: string,
  userName: string,
  action: RlTournamentAction,
): RlRegistrationResponse {
  if (action === 'leave') {
    if (!tournament.main.open && !tournament.secondChance?.open) {
      return { ok: false, reason: 'closed', message: 'Ce tournoi a déjà commencé.' };
    }
    const updated: RlTournamentCard = {
      ...tournament,
      main: {
        ...tournament.main,
        joined: false,
        participants: tournament.main.participants.filter((p) => p.id !== userId),
      },
      secondChance: tournament.secondChance
        ? {
          ...tournament.secondChance,
          joined: false,
          participants: tournament.secondChance.participants.filter((p) => p.id !== userId),
        }
        : null,
      canLeave: false,
    };
    return { ok: true, tournament: updated };
  }

  if (action === 'join') {
    if (!tournament.main.open) return { ok: false, reason: 'closed', message: 'Ce tournoi a déjà commencé.' };
    const participants = tournament.main.participants.some((p) => p.id === userId)
      ? tournament.main.participants
      : [...tournament.main.participants, { id: userId, name: userName }];
    return {
      ok: true,
      tournament: {
        ...tournament,
        main: { ...tournament.main, joined: true, participants },
        canLeave: true,
      },
    };
  }

  if (!tournament.secondChance) {
    return { ok: false, reason: 'no-second-chance', message: "Ce tournoi n'a pas de seconde chance." };
  }
  if (!tournament.secondChance.open) {
    return { ok: false, reason: 'second-chance-closed', message: 'La seconde chance a déjà commencé.' };
  }
  const participants = tournament.secondChance.participants.some((p) => p.id === userId)
    ? tournament.secondChance.participants
    : [...tournament.secondChance.participants, { id: userId, name: userName }];
  return {
    ok: true,
    tournament: {
      ...tournament,
      secondChance: { ...tournament.secondChance, joined: true, participants },
      canLeave: true,
    },
  };
}

export async function fetchRocketLeague(session: Session): Promise<RocketLeagueSummary> {
  if (session.mode === 'preview') return structuredClone(getPreviewState());
  return getJson<RocketLeagueSummary>('/api/activity/rocket-league', session.accessToken);
}

export async function registerRlTournament(
  session: Session,
  tournamentId: string,
  action: RlTournamentAction,
): Promise<RlRegistrationResponse> {
  if (session.mode === 'preview') {
    const state = getPreviewState();
    const index = state.tournaments.findIndex((t) => t.id === tournamentId);
    if (index === -1) return { ok: false, reason: 'unknown', message: "Ce tournoi n'est plus suivi." };
    const result = applyPreviewRegistration(state.tournaments[index], SAMPLE_HOME.user.id, SAMPLE_HOME.user.displayName, action);
    if (result.ok) state.tournaments[index] = result.tournament;
    return result;
  }

  const response = await fetch(`/api/activity/rocket-league/tournaments/${encodeURIComponent(tournamentId)}/registration`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
    },
    body: JSON.stringify({ action }),
  });

  if (response.ok) return response.json() as Promise<RlRegistrationResponse>;
  const payload = (await response.json().catch(() => null)) as Partial<RlRegistrationResponse> | null;
  if (payload && payload.ok === false && typeof payload.message === 'string' && typeof payload.reason === 'string') {
    return payload as RlRegistrationResponse;
  }
  throw new HttpError(response.status, `/api/activity/rocket-league/tournaments/${tournamentId}/registration`);
}
