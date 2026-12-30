import type { Client } from 'discord.js';
import { ensurePlayerAccount, mintOnce } from '../../../shared/economy/wallet';
import { gamesHubChannelId } from '../../../shared/games/game-channel';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import type { ArenaPrizeGranter, ArenaProfileStore } from '../arena.ports';
import type { AnyDiscipline } from '../discipline';
import { ARENA_DISCIPLINES, findDiscipline } from '../disciplines';
import { PilotRepository } from '../modules/rocket-league/repositories/pilot.repository';
import { ROCKET_LEAGUE_ID } from '../modules/rocket-league/rocket-league.module';
import { ArenaChannelRepository } from '../repositories/arena-channel.repository';
import { arenaEditionRepository, arenaSettingsRepository, ArenaLaunchRepository, ArenaViewerRepository } from '../repositories/arena.repository';
import { ArenaAdminService } from './arena-admin.service';
import { discordArenaChannels } from './arena-channel.discord';
import { ArenaChannelService, type ArenaChannelContext } from './arena-channel.service';
import { ArenaLifecycleService } from './arena-lifecycle.service';
import { ArenaPlayerService } from './arena-player.service';
import { ArenaRevealService } from './arena-reveal.service';

export const ARENA_LOG = { feature: 'arena', title: '🏆 Arène' };

const PLACEMENT_LABELS = { champion: 'champion', finalist: 'finaliste', semifinalist: '3e-4e place' } as const;

const PROFILE_STORES: Record<string, ArenaProfileStore> = { [ROCKET_LEAGUE_ID]: PilotRepository };

const now = () => new Date();

export const moneyPrize: ArenaPrizeGranter = {
  async grant(award) {
    if (award.money <= 0) return;
    await ensurePlayerAccount({ id: award.userId, username: award.name });
    await mintOnce(award.userId, award.money, `${award.disciplineName} #${award.editionNumber} — ${PLACEMENT_LABELS[award.placement]}`, award.receipt, ARENA_LOG.feature);
  },
};

interface DisciplineRuntime {
  discipline: AnyDiscipline;
  editions: ReturnType<typeof arenaEditionRepository>;
  settings: ReturnType<typeof arenaSettingsRepository>;
  lifecycle?: ArenaLifecycleService;
  player?: ArenaPlayerService;
  admin?: ArenaAdminService;
}

const runtimes = new Map<string, DisciplineRuntime>();

function runtimeOf(discipline: AnyDiscipline): DisciplineRuntime {
  let runtime = runtimes.get(discipline.id);
  if (!runtime) {
    runtime = { discipline, editions: arenaEditionRepository(discipline), settings: arenaSettingsRepository(discipline, now) };
    runtimes.set(discipline.id, runtime);
  }
  return runtime;
}

export function arenaDiscipline(id: string): AnyDiscipline | null {
  return findDiscipline(id);
}

export function enabledDisciplines(): AnyDiscipline[] {
  return ARENA_DISCIPLINES.filter(discipline => discipline.enabled());
}

let channels: ArenaChannelService | null = null;
let reveals: ArenaRevealService | null = null;

async function resolveEdition(editionId: string): Promise<ArenaChannelContext | null> {
  for (const discipline of ARENA_DISCIPLINES) {
    const runtime = runtimeOf(discipline);
    const edition = await runtime.editions.byId(editionId);
    if (edition) return { edition, discipline, settings: await runtime.settings.get() };
  }
  return null;
}

export function arenaReveals(): ArenaRevealService {
  reveals ??= new ArenaRevealService({ store: ArenaChannelRepository, resolve: resolveEdition, now });
  return reveals;
}

export function arenaChannels(client: Client): ArenaChannelService {
  channels ??= new ArenaChannelService({
    store: ArenaChannelRepository,
    resolve: resolveEdition,
    disciplineOf: findDiscipline,
    gateway: discordArenaChannels(client, { guildId: getGuildId(), gamesChannelId: () => gamesHubChannelId() }),
    now,
    warn: message => LogService.warning(message, ARENA_LOG),
  });
  return channels;
}

export function arenaLifecycle(client: Client, discipline: AnyDiscipline): ArenaLifecycleService {
  const runtime = runtimeOf(discipline);
  runtime.lifecycle ??= new ArenaLifecycleService({
    discipline,
    editions: runtime.editions,
    launches: ArenaLaunchRepository,
    settings: runtime.settings,
    prizes: [moneyPrize],
    announcer: arenaChannels(client),
    now,
    onError: (message, error) => LogService.warning(`${discipline.view.name} — ${message} : ${(error as Error).message}`, ARENA_LOG),
  });
  return runtime.lifecycle;
}

export function arenaPlayers(discipline: AnyDiscipline): ArenaPlayerService {
  const runtime = runtimeOf(discipline);
  const profiles = PROFILE_STORES[discipline.id];
  if (!profiles) throw new Error(`Aucun stockage de profils pour la discipline ${discipline.id}`);
  runtime.player ??= new ArenaPlayerService({ discipline, editions: runtime.editions, profiles, viewers: ArenaViewerRepository, now });
  return runtime.player;
}

export function arenaAdmin(client: Client, discipline: AnyDiscipline): ArenaAdminService {
  const runtime = runtimeOf(discipline);
  runtime.admin ??= new ArenaAdminService({
    discipline,
    editions: runtime.editions,
    channels: ArenaChannelRepository,
    channelCleanup: arenaChannels(client),
    settings: runtime.settings,
    lifecycle: arenaLifecycle(client, discipline),
    now,
  });
  return runtime.admin;
}
