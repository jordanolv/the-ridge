import { defaultArenaSettings } from '../../../src/features/arena/arena-settings';
import type {
  ArenaAdminCatalog,
  ArenaAdminEdition,
  ArenaAdminSettings,
  ArenaAdminView,
  ArenaChannelCleanup,
  ArenaLaunchInput,
  ArenaLifecycleStep,
  ArenaSettingsPatch,
} from '../../../src/features/arena/arena.types';
import { adminDiscipline, type AnyDiscipline } from '../../../src/features/arena/discipline';
import { describeFormat, formatForDraw, FORMAT_PRESETS } from '../../../src/features/arena/formats/format.rules';
import { rocketLeague } from '../../../src/features/arena/modules/rocket-league/rocket-league.module';
import { plannedStepNames } from '../../../src/features/arena/services/arena-view';
import { adminCall } from './admin-sections-api';
import type { Session } from './session';

const DAY = 24 * 3600_000;
const PREVIEW_DISCIPLINES: readonly AnyDiscipline[] = [rocketLeague];

interface PreviewState {
  discipline: AnyDiscipline;
  view: ArenaAdminView;
}

const previews = new Map<string, PreviewState>(
  PREVIEW_DISCIPLINES.map(discipline => [
    discipline.view.id,
    {
      discipline,
      view: {
        discipline: adminDiscipline(discipline),
        settings: defaultArenaSettings(discipline, new Date()),
        current: null,
        nextRecurrenceAt: null,
        history: [{ id: 'apercu-1', number: 1, status: 'finished', champion: 'Emma', finishedAt: new Date(Date.now() - 6 * DAY).toISOString() }],
        pendingCleanup: [],
      },
    },
  ]),
);

const previewCatalog: ArenaAdminCatalog = {
  disciplines: PREVIEW_DISCIPLINES.map(discipline => ({ ...adminDiscipline(discipline), enabled: true })),
  presets: FORMAT_PRESETS,
};

function previewOf(id: string): PreviewState {
  const state = previews.get(id);
  if (!state) throw new Error('Discipline inconnue.');
  return state;
}

function previewEdition({ discipline, view }: PreviewState, input: ArenaLaunchInput): ArenaAdminEdition {
  return {
    id: 'apercu-2',
    number: 2,
    status: 'registration',
    ...input,
    formatSummary: describeFormat(input.format, input.size),
    settingsSummary: discipline.describeSettings(input.settings),
    humans: [
      { id: '1', name: 'Lucas' },
      { id: '2', name: 'Emma' },
    ],
    schedule: [],
    nextEventAt: input.startsAt,
    rewardsPaid: false,
    channel: view.settings.channel.enabled ? { status: 'dedicated', channelId: 'apercu-salon', reason: null } : null,
  };
}

function previewForce({ view }: PreviewState): ArenaLifecycleStep {
  const current = view.current;
  if (!current) return 'idle';
  if (current.status === 'registration') {
    const { matchHours } = current;
    if (!current.fillBots) {
      current.size = current.humans.length;
      current.format = formatForDraw(current.format, current.size);
      current.formatSummary = describeFormat(current.format, current.size);
    }
    current.status = 'running';
    current.startsAt = new Date().toISOString();
    current.schedule = plannedStepNames(current).map((name, index) => {
      const resolvesAt = new Date(Date.now() + (1 + Math.floor(index / matchHours.length)) * DAY);
      resolvesAt.setHours(matchHours[index % matchHours.length], 0, 0, 0);
      return { index, name, resolvesAt: resolvesAt.toISOString(), resolved: false };
    });
    current.nextEventAt = current.schedule[0]?.resolvesAt ?? null;
    return 'draw';
  }
  const step = current.schedule.find(candidate => !candidate.resolved);
  if (step) {
    step.resolved = true;
    if (step.index === current.schedule.length - 1) current.status = 'awards';
    return 'round';
  }
  view.history.unshift({ id: current.id, number: current.number, status: 'finished', champion: 'Lucas', finishedAt: new Date().toISOString() });
  view.current = null;
  return 'awards';
}

export function arenaAdminApi(session: Session) {
  const isPreview = session.mode === 'preview';
  const clone = <T>(value: T): T => structuredClone(value);
  const path = (discipline: string, suffix = '') => `/arena/${encodeURIComponent(discipline)}${suffix}`;
  return {
    catalog: async (): Promise<ArenaAdminCatalog> => (isPreview ? clone(previewCatalog) : adminCall(session, 'GET', '/arena')),
    view: async (discipline: string): Promise<ArenaAdminView> => (isPreview ? clone(previewOf(discipline).view) : adminCall(session, 'GET', path(discipline))),
    saveSettings: async (discipline: string, patch: ArenaSettingsPatch): Promise<ArenaAdminSettings> => {
      if (!isPreview) return adminCall(session, 'PUT', path(discipline, '/settings'), patch);
      const state = previewOf(discipline);
      state.view.settings = { ...state.view.settings, ...patch };
      return clone(state.view.settings);
    },
    launch: async (discipline: string, input: ArenaLaunchInput): Promise<ArenaAdminEdition> => {
      if (!isPreview) return adminCall(session, 'POST', path(discipline, '/launch'), input);
      const state = previewOf(discipline);
      state.view.current = previewEdition(state, input);
      state.view.settings = { ...state.view.settings, defaults: input };
      return clone(state.view.current);
    },
    force: async (discipline: string): Promise<{ step: ArenaLifecycleStep }> =>
      isPreview ? { step: previewForce(previewOf(discipline)) } : adminCall(session, 'POST', path(discipline, '/force')),
    cancel: async (discipline: string): Promise<{ cancelled: boolean }> => {
      if (!isPreview) return adminCall(session, 'POST', path(discipline, '/cancel'));
      const state = previewOf(discipline);
      const cancelled = state.view.current !== null;
      state.view.current = null;
      return { cancelled };
    },
    deleteEdition: async (discipline: string, editionId: string): Promise<{ alreadyDeleted: boolean; channels: ArenaChannelCleanup }> => {
      if (!isPreview) return adminCall(session, 'DELETE', path(discipline, `/editions/${encodeURIComponent(editionId)}`));
      const state = previewOf(discipline);
      state.view.history = state.view.history.filter(edition => edition.id !== editionId);
      return { alreadyDeleted: false, channels: { status: 'done', reason: null, keptCategory: false } };
    },
  };
}

export type ArenaAdminApi = ReturnType<typeof arenaAdminApi>;
