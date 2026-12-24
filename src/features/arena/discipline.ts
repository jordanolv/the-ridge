import type { ArenaAdminDiscipline, ArenaDisciplineView, ArenaGame, ArenaSettingField, Side } from './arena.types';
import type { FormatConfig } from './formats/format.types';
import type { Rng } from './rng';
import type { Stepwise } from './stepwise';

export interface ArenaEntrant<Profile = unknown> {
  id: string;
  name: string;
  isBot: boolean;
  profile: Profile;
}

export interface MatchContext<Settings> {
  bestOf: number;
  version: number;
  settings: Settings;
}

export interface SimulatedMatch<Replay extends ArenaGame> {
  wins: [number, number];
  winner: Side;
  games: Replay[];
}

export interface DisciplineTexts {
  pitch: string;
  createProfile: string;
  open: string;
  awardsFooter: string;
}

export interface DisciplineLeaderboard {
  key: string;
  title: string;
  emoji: string;
  unit: string;
}

export interface ArenaDiscipline<Profile = unknown, Settings = unknown, Replay extends ArenaGame = ArenaGame> {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly version: number;
  readonly view: ArenaDisciplineView;
  readonly accentColor: number;
  readonly channelSlug: string;
  readonly receiptPrefix: string;
  readonly texts: DisciplineTexts;
  readonly leaderboards: readonly DisciplineLeaderboard[];
  readonly defaults: { size: number; format: FormatConfig; settings: Settings };
  readonly settingFields: readonly ArenaSettingField[];
  enabled(): boolean;
  parseSettings(raw: unknown): Settings | null;
  readSettings(stored: unknown): Settings;
  describeSettings(settings: Settings): string[];
  readonly settingsError: string;
  parseProfile(raw: unknown): Profile | null;
  readProfile(stored: unknown): Profile;
  makeBots(count: number, rng: Rng): ArenaEntrant<Profile>[];
  simulateMatch(seed: number, participants: readonly [ArenaEntrant<Profile>, ArenaEntrant<Profile>], context: MatchContext<Settings>): Stepwise<SimulatedMatch<Replay>>;
}

export type AnyDiscipline = ArenaDiscipline<any, any, any>;

export function adminDiscipline(discipline: AnyDiscipline): ArenaAdminDiscipline {
  return { ...discipline.view, settingFields: [...discipline.settingFields], defaultSize: discipline.defaults.size };
}
