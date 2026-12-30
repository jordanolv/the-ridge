import type { ComponentType } from 'react';
import type { ArenaEntrantView, ArenaGame, ArenaProfileRecord, Side } from '../../../../../src/features/arena/arena.types';

export const REPLAY_SPEEDS = [1, 2, 4] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export type ProfileAction = 'save' | 'save-and-join';

export interface ArenaProfileEditorProps<Profile> {
  profile: ArenaProfileRecord<Profile> | null;
  name: string;
  canJoin: boolean;
  busy: boolean;
  onSubmit: (input: Profile, action: ProfileAction) => void;
}

export interface ArenaReplayProps<Profile, Replay extends ArenaGame> {
  replay: Replay;
  players: Record<Side, ArenaEntrantView<Profile>>;
  speed: ReplaySpeed;
  onSpeed: (speed: ReplaySpeed) => void;
  onFinished: () => void;
}

export interface ArenaModuleView<Profile = unknown, Replay extends ArenaGame = ArenaGame> {
  id: string;
  color: (profile: Profile) => string;
  Avatar: ComponentType<{ profile: Profile; size: number; mirrored?: boolean }>;
  ProfileEditor: ComponentType<ArenaProfileEditorProps<Profile>>;
  Replay: ComponentType<ArenaReplayProps<Profile, Replay>>;
}
