import { plannedSteps } from '../../../src/features/kickoff/bracket/tournament';
import { DEFAULT_CHANNEL_SETTINGS, DEFAULT_FORMAT, DEFAULT_REWARDS } from '../../../src/features/kickoff/kickoff.rules';
import type { KickoffAdminEdition, KickoffAdminSettings, KickoffAdminView, KickoffLaunchInput } from '../../../src/features/kickoff/kickoff.types';
import { adminCall } from './admin-sections-api';
import type { Session } from './session';

export type KickoffSettingsPatch = Partial<Pick<KickoffAdminSettings, 'announceChannelId' | 'channel' | 'recurrence'>>;
export type KickoffForceStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'idle';

const DAY = 24 * 3600_000;

const preview: KickoffAdminView = {
  settings: {
    announceChannelId: null,
    channel: DEFAULT_CHANNEL_SETTINGS,
    recurrence: { enabled: false, registrationDays: 3 },
    defaults: { startsAt: new Date(Date.now() + 3 * DAY).toISOString(), ...DEFAULT_FORMAT, rewards: DEFAULT_REWARDS },
  },
  current: null,
  nextRecurrenceAt: null,
  history: [{ id: 'apercu-1', number: 1, status: 'finished', champion: 'Emma', finishedAt: new Date(Date.now() - 6 * DAY).toISOString() }],
};

function previewEdition({ startsAt, rewards, ...config }: KickoffLaunchInput): KickoffAdminEdition {
  return {
    id: 'apercu-2',
    number: 2,
    status: 'registration',
    startsAt,
    format: 'swiss',
    config,
    rewards,
    humans: [
      { id: '1', name: 'Lucas' },
      { id: '2', name: 'Emma' },
    ],
    schedule: [],
    nextEventAt: startsAt,
    rewardsPaid: false,
    channel: preview.settings.channel.enabled ? { status: 'dedicated', channelId: 'apercu-salon', reason: null } : null,
  };
}

function previewForce(): KickoffForceStep {
  const current = preview.current;
  if (!current) return 'idle';
  if (current.status === 'registration') {
    const { matchHours } = current.config;
    current.status = 'running';
    current.startsAt = new Date().toISOString();
    current.schedule = plannedSteps(current.config).map((name, index) => {
      const resolvesAt = new Date(Date.now() + (1 + Math.floor(index / matchHours.length)) * DAY);
      resolvesAt.setHours(matchHours[index % matchHours.length], 0, 0, 0);
      return { index, name, resolvesAt: resolvesAt.toISOString(), resolved: false };
    });
    current.nextEventAt = current.schedule[0].resolvesAt;
    return 'draw';
  }
  const step = current.schedule.find(candidate => !candidate.resolved);
  if (step) {
    step.resolved = true;
    if (step.index === current.schedule.length - 1) current.status = 'awards';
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
