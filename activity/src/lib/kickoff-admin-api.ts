import { DEFAULT_REWARDS, roundCount, roundName } from '../../../src/features/kickoff/kickoff.rules';
import type { KickoffAdminEdition, KickoffAdminSettings, KickoffAdminView, KickoffLaunchInput } from '../../../src/features/kickoff/kickoff.types';
import { adminCall } from './admin-sections-api';
import type { Session } from './session';

export type KickoffSettingsPatch = Partial<Pick<KickoffAdminSettings, 'announceChannelId' | 'recurrence'>>;
export type KickoffForceStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'idle';

const DAY = 24 * 3600_000;

const preview: KickoffAdminView = {
  settings: {
    announceChannelId: null,
    recurrence: { enabled: false, registrationDays: 3 },
    defaults: { startsAt: new Date(Date.now() + 3 * DAY).toISOString(), bracketSize: 16, roundHour: 21, rewards: DEFAULT_REWARDS },
  },
  current: null,
  nextRecurrenceAt: null,
  history: [{ id: 'apercu-1', number: 1, status: 'finished', champion: 'Emma', finishedAt: new Date(Date.now() - 6 * DAY).toISOString() }],
};

function previewEdition(input: KickoffLaunchInput): KickoffAdminEdition {
  return {
    id: 'apercu-2',
    number: 2,
    status: 'registration',
    startsAt: input.startsAt,
    roundHour: input.roundHour,
    bracketSize: input.bracketSize,
    rewards: input.rewards,
    humans: [
      { id: '1', name: 'Lucas' },
      { id: '2', name: 'Emma' },
    ],
    rounds: [],
    nextEventAt: input.startsAt,
    rewardsPaid: false,
  };
}

function previewForce(): KickoffForceStep {
  const current = preview.current;
  if (!current) return 'idle';
  if (current.status === 'registration') {
    const total = roundCount(current.bracketSize);
    current.status = 'running';
    current.rounds = Array.from({ length: total }, (_, index) => ({ index, name: roundName(index, total), resolvesAt: new Date(Date.now() + (index + 1) * DAY).toISOString(), resolved: false }));
    current.nextEventAt = current.rounds[0].resolvesAt;
    return 'draw';
  }
  const round = current.rounds.find(candidate => !candidate.resolved);
  if (round) {
    round.resolved = true;
    if (round.index === current.rounds.length - 1) current.status = 'awards';
    return 'round';
  }
  preview.history.unshift({ id: current.id, number: current.number, status: 'finished', champion: 'Lucas', finishedAt: new Date().toISOString() });
  preview.current = null;
  return 'awards';
}

export function kickoffAdminApi(session: Session) {
  const isPreview = session.mode === 'preview';
  const clone = <T>(value: T): T => structuredClone(value);
  return {
    view: async (): Promise<KickoffAdminView> => (isPreview ? clone(preview) : adminCall(session, 'GET', '/kickoff')),
    saveSettings: async (patch: KickoffSettingsPatch): Promise<KickoffAdminSettings> => {
      if (!isPreview) return adminCall(session, 'PUT', '/kickoff/settings', patch);
      preview.settings = { ...preview.settings, ...patch };
      return clone(preview.settings);
    },
    launch: async (input: KickoffLaunchInput): Promise<KickoffAdminEdition> => {
      if (!isPreview) return adminCall(session, 'POST', '/kickoff/launch', input);
      if (preview.current) throw new Error('Une édition est déjà en cours.');
      preview.settings.defaults = input;
      preview.current = previewEdition(input);
      return clone(preview.current);
    },
    force: async (): Promise<{ step: KickoffForceStep }> => (isPreview ? { step: previewForce() } : adminCall(session, 'POST', '/kickoff/force')),
    cancel: async (): Promise<{ cancelled: boolean }> => {
      if (!isPreview) return adminCall(session, 'POST', '/kickoff/cancel');
      const cancelled = preview.current !== null;
      preview.current = null;
      return { cancelled };
    },
  };
}
