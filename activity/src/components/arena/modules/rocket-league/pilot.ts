import type { ArenaEntrantView } from '../../../../../../src/features/arena/arena.types';
import type { KickoffCar, KickoffProfile, KickoffStats } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';

export interface PilotView {
  id: string;
  name: string;
  isBot: boolean;
  isMe: boolean;
  stats: KickoffStats;
  car: KickoffCar;
}

export type PilotEntrant = ArenaEntrantView<KickoffProfile>;

export const pilotOf = ({ id, name, isBot, isMe, profile }: PilotEntrant): PilotView => ({ id, name, isBot, isMe, stats: profile.stats, car: profile.car });
