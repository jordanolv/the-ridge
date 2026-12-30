import type { AnyDiscipline } from './discipline';
import { LEGACY_DISCIPLINE } from './legacy';
import { rocketLeague } from './modules/rocket-league/rocket-league.module';

export const ARENA_DISCIPLINES: readonly AnyDiscipline[] = [rocketLeague];

export function findDiscipline(id: string | null | undefined, disciplines: readonly AnyDiscipline[] = ARENA_DISCIPLINES): AnyDiscipline | null {
  const key = id ?? LEGACY_DISCIPLINE;
  return disciplines.find(discipline => discipline.id === key || discipline.aliases.includes(key)) ?? null;
}

export function storedIds(discipline: AnyDiscipline): (string | null)[] {
  const ids: (string | null)[] = [discipline.id, ...discipline.aliases];
  return discipline.aliases.includes(LEGACY_DISCIPLINE) ? [...ids, null] : ids;
}
