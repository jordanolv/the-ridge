import {
  mongoActionEchoMigrationStore,
  runActionEchoMigration,
  type ActionEchoMigrationResult,
  type ActionEchoMigrationStore,
} from './refuge-action-echo.migration';

export const DAILY_ECHO_MIGRATION_MARKER = 'refuge-daily-echo-v1';

export const mongoDailyEchoMigrationStore = mongoActionEchoMigrationStore(
  DAILY_ECHO_MIGRATION_MARKER,
  'daily',
  'milestone_only',
  'always',
);

export function runDailyEchoMigration(
  store: ActionEchoMigrationStore = mongoDailyEchoMigrationStore,
): Promise<ActionEchoMigrationResult> {
  return runActionEchoMigration(store);
}
