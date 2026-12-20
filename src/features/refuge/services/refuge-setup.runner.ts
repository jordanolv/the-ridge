import { REFUGE_TARGET_CHANNELS, type RefugeConfig, type RefugeTargetChannel } from '../refuge.types';
import { RefugeConfigValidationError } from './refuge-config.service';
import { applyRefugeSetupPlan, RefugeSetupApplyError, type RefugeSetupDeps } from './refuge-setup.executor';
import { planDiscordRefugeSetup, selectSetupGuild, type GuildSnapshot, type GuildSummary, type RefugeSetupOptions } from './refuge-setup.planner';
import { formatSetupPlan, formatSetupReport } from './refuge-setup.report';

export interface RefugeSetupRunnerDeps {
  guilds(): GuildSummary[];
  envGuildId: string | null | undefined;
  snapshot(guildId: string, knownChannelIds: string[]): Promise<GuildSnapshot>;
  loadConfig(guildId: string): Promise<RefugeConfig>;
  configuredChannels(): Promise<Partial<Record<RefugeTargetChannel, string | null>>>;
  applyDeps(guildId: string): RefugeSetupDeps;
  print(text: string): void;
}

const describeError = (error: unknown) =>
  error instanceof RefugeConfigValidationError ? `configuration refusée : ${error.errors.join(' · ')}` : error instanceof Error ? error.message : String(error);

function knownChannelIds(config: RefugeConfig, configured: Partial<Record<RefugeTargetChannel, string | null>>): string[] {
  const ids = [config.settings.panelChannelId, ...REFUGE_TARGET_CHANNELS.flatMap(key => [config.settings[key], configured[key]])];
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

export async function runRefugeSetup(options: RefugeSetupOptions, deps: RefugeSetupRunnerDeps): Promise<number> {
  const selection = selectSetupGuild(deps.guilds(), { requestedGuildId: options.guildId, envGuildId: deps.envGuildId, apply: options.apply });
  if (selection.ok === false) {
    deps.print(`✗ ${selection.error}`);
    return 1;
  }

  const guildId = selection.guild.id;
  const [config, configuredChannels] = await Promise.all([deps.loadConfig(guildId), deps.configuredChannels()]);
  const guild = await deps.snapshot(guildId, knownChannelIds(config, configuredChannels));
  const result = planDiscordRefugeSetup({ guild, config, configuredChannels, options });
  if (result.ok === false) {
    for (const error of result.errors) deps.print(`✗ ${error}`);
    return 1;
  }

  deps.print(formatSetupPlan(result.plan, options.apply));
  if (!options.apply) {
    deps.print('\nRelance avec --apply pour appliquer ce plan.');
    return 0;
  }

  try {
    deps.print(`\n${formatSetupReport(await applyRefugeSetupPlan(result.plan, deps.applyDeps(guildId)))}`);
    return 0;
  } catch (error) {
    const cause = error instanceof RefugeSetupApplyError ? error.cause : error;
    if (error instanceof RefugeSetupApplyError) deps.print(`\n${formatSetupReport(error.report)}`);
    deps.print(`✗ Mise en place interrompue : ${describeError(cause)}`);
    return 1;
  }
}
