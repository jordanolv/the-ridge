import {
  mongoActionEchoMigrationStore,
  runActionEchoMigration,
  type ActionEchoMigrationResult,
  type ActionEchoMigrationStore,
} from './refuge-action-echo.migration';

export const RL_TOURNAMENTS_ECHO_MIGRATION_MARKER = 'refuge-rl-tournaments-echo-v1';

export const mongoRlTournamentsEchoMigrationStore = mongoActionEchoMigrationStore(
  RL_TOURNAMENTS_ECHO_MIGRATION_MARKER,
  'rl-tournaments',
  'off',
  'always',
);

export function runRlTournamentsEchoMigration(
  store: ActionEchoMigrationStore = mongoRlTournamentsEchoMigrationStore,
): Promise<ActionEchoMigrationResult> {
  return runActionEchoMigration(store);
}
