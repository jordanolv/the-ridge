import type { ArenaModuleView } from './module';
import { rocketLeagueView } from './rocket-league';

const MODULES: readonly ArenaModuleView<never, never>[] = [rocketLeagueView as unknown as ArenaModuleView<never, never>];

export function arenaModuleView<Profile = unknown>(discipline: string): ArenaModuleView<Profile> | null {
  return (MODULES.find(module => module.id === discipline) as unknown as ArenaModuleView<Profile> | undefined) ?? null;
}
