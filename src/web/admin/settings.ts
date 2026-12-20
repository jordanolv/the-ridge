import { ChannelType } from 'discord.js';
import type { BotClient } from '../../bot/client';
import { AppConfigService } from '../../features/discord/services/app-config.service';
import { PeakHuntersConfigRepository } from '../../features/peak-hunters/repositories/peak-hunters-config.repository';
import { PersonalityTestConfigRepository } from '../../features/personality-test/repositories/personality-test-config.repository';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import { rlChannels } from '../../features/rocket-league/services/rl-discord.gateway';
import { VoiceConfigRepository } from '../../features/voice/repositories/voice-config.repository';
import { VoiceService } from '../../features/voice/services/voice.service';
import type { AdminFeaturesConfigView, AdminResult, AdminVoiceView } from './admin-parity.types';
import { loadRocketLeagueSettings, updateRocketLeagueSettings } from './rocket-league-settings';

const optionalId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

export async function loadVoiceAdmin(client: BotClient): Promise<AdminVoiceView> {
  const config = await VoiceService.getOrCreateConfig();
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  return {
    enabled: config.enabled,
    notificationChannelId: config.notificationChannelId ?? null,
    joinChannels: (config.joinChannels ?? []).map((j) => ({
      id: j.id,
      name: guild?.channels.cache.get(j.id)?.name ?? `(inconnu : ${j.id})`,
      nameTemplate: j.nameTemplate,
    })),
  };
}

export async function updateVoiceAdmin(body: Record<string, unknown>): Promise<void> {
  if (typeof body.enabled === 'boolean') await VoiceService.toggleFeature(body.enabled);
  if ('notificationChannelId' in body) {
    await VoiceConfigRepository.setNotificationChannel(typeof body.notificationChannelId === 'string' ? body.notificationChannelId : '');
  }
}

export async function addVoiceJoinChannel(client: BotClient, rawChannelId: unknown): Promise<AdminResult> {
  const channelId = String(rawChannelId ?? '');
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const channel = guild?.channels.cache.get(channelId);
  if (!channel || channel.type !== ChannelType.GuildVoice) {
    return { ok: false, status: 400, error: 'Channel vocal invalide' };
  }
  await VoiceService.addJoinChannel(channelId, channel.parentId ?? '');
  return { ok: true, data: { ok: true } };
}

export async function removeVoiceJoinChannel(id: string): Promise<void> {
  await VoiceService.removeJoinChannel(id);
}

export async function loadFeaturesConfig(): Promise<AdminFeaturesConfigView> {
  const [app, ph, ptest, quiz, rocketLeague] = await Promise.all([
    AppConfigService.getOrCreateConfig(),
    PeakHuntersConfigRepository.getOrCreate(),
    PersonalityTestConfigRepository.getOrCreate(),
    QuizConfigRepository.getOrCreate(),
    loadRocketLeagueSettings(),
  ]);
  const f = (app.features ?? {}) as any;
  const generalChannels = (app.config.channels ?? {}) as Record<string, string>;
  return {
    quiz: { enabled: quiz.enabled !== false },
    general: {
      prefix: app.config.prefix ?? '!',
      primaryColor: (app.config.colors as any)?.get?.('primary') ?? '#dac1ff',
      welcomeChannelId: generalChannels.welcome ?? null,
      commandesChannelId: generalChannels.commandes ?? null,
      arcadeChannelId: generalChannels.arcade ?? null,
    },
    'peak-hunters': {
      enabled: ph.enabled,
      spawnChannelId: ph.spawnChannelId ?? null,
      notificationChannelId: ph.notificationChannelId ?? null,
      raidChannelId: ph.raidChannelId ?? null,
      activityPacksChannelId: ph.activityPacksChannelId ?? null,
    },
    'chat-gaming': { enabled: f.chatGaming?.enabled ?? false, channelId: f.chatGaming?.channelId || null },
    party: { enabled: f.party?.enabled ?? false, channelId: f.party?.channelId || null, defaultRoleId: f.party?.defaultRoleId ?? null },
    birthday: { enabled: f.birthday?.enabled ?? false, channelId: f.birthday?.channel || null },
    suggestion: { enabled: f.suggestion?.enabled ?? false, channelIds: f.suggestion?.channels ?? [] },
    leveling: { enabled: f.leveling?.enabled ?? false, taux: f.leveling?.taux ?? 1, notifLevelUp: f.leveling?.notifLevelUp ?? true },
    'personality-test': { channelId: ptest.channelId ?? null },
    'rocket-league': rocketLeague,
  };
}

export async function updateFeatureConfig(feature: string, body: Record<string, unknown>): Promise<AdminResult> {
  if (feature === 'peak-hunters') {
    const ph = await PeakHuntersConfigRepository.getOrCreate();
    if (typeof body.enabled === 'boolean') ph.enabled = body.enabled;
    if ('spawnChannelId' in body) ph.spawnChannelId = optionalId(body.spawnChannelId) ?? undefined;
    if ('notificationChannelId' in body) ph.notificationChannelId = optionalId(body.notificationChannelId) ?? undefined;
    if ('raidChannelId' in body) ph.raidChannelId = optionalId(body.raidChannelId) ?? undefined;
    if ('activityPacksChannelId' in body) ph.activityPacksChannelId = optionalId(body.activityPacksChannelId) ?? undefined;
    await ph.save();
    return { ok: true, data: { ok: true } };
  }

  if (feature === 'personality-test') {
    await PersonalityTestConfigRepository.update({ channelId: optionalId(body.channelId) ?? '' });
    return { ok: true, data: { ok: true } };
  }

  if (feature === 'rocket-league') {
    const problem = await updateRocketLeagueSettings(rlChannels, body);
    if (problem) return { ok: false, status: 400, error: problem };
    return { ok: true, data: { ok: true } };
  }

  if (feature === 'quiz') {
    if (typeof body.enabled === 'boolean') {
      const quiz = await QuizConfigRepository.getOrCreate();
      quiz.enabled = body.enabled;
      await quiz.save();
    }
    return { ok: true, data: { ok: true } };
  }

  if (feature === 'general') {
    const app = await AppConfigService.getOrCreateConfig();
    if (typeof body.prefix === 'string' && body.prefix.trim() && body.prefix.length <= 5) {
      app.config.prefix = body.prefix.trim();
    }
    if (typeof body.primaryColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(body.primaryColor)) {
      (app.config.colors as any).set('primary', body.primaryColor);
      app.markModified('config.colors');
    }
    if (!app.config.channels) app.config.channels = {};
    const chans = app.config.channels as Record<string, string>;
    for (const [bodyKey, chanKey] of [
      ['welcomeChannelId', 'welcome'],
      ['commandesChannelId', 'commandes'],
      ['arcadeChannelId', 'arcade'],
    ] as const) {
      if (bodyKey in body) {
        const value = optionalId(body[bodyKey]);
        if (value) chans[chanKey] = value;
        else delete chans[chanKey];
      }
    }
    app.markModified('config.channels');
    await app.save();
    return { ok: true, data: { ok: true } };
  }

  const appFeatures: Record<string, { key: string; apply: (cfg: any) => void }> = {
    'chat-gaming': {
      key: 'chatGaming',
      apply: (cfg) => {
        if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
        if ('channelId' in body) cfg.channelId = optionalId(body.channelId) ?? '';
      },
    },
    party: {
      key: 'party',
      apply: (cfg) => {
        if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
        if ('channelId' in body) cfg.channelId = optionalId(body.channelId) ?? '';
        if ('defaultRoleId' in body) cfg.defaultRoleId = optionalId(body.defaultRoleId) ?? undefined;
      },
    },
    birthday: {
      key: 'birthday',
      apply: (cfg) => {
        if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
        if ('channelId' in body) cfg.channel = optionalId(body.channelId) ?? '';
      },
    },
    suggestion: {
      key: 'suggestion',
      apply: (cfg) => {
        if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
        if (Array.isArray(body.channelIds)) cfg.channels = body.channelIds.filter((c: unknown) => typeof c === 'string');
      },
    },
    leveling: {
      key: 'leveling',
      apply: (cfg) => {
        if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
        if (typeof body.notifLevelUp === 'boolean') cfg.notifLevelUp = body.notifLevelUp;
        const taux = parseFloat(String(body.taux));
        if ('taux' in body && Number.isFinite(taux) && taux > 0) cfg.taux = taux;
      },
    },
  };

  const handler = appFeatures[feature];
  if (!handler) return { ok: false, status: 404, error: 'Feature inconnue' };

  const app = await AppConfigService.getOrCreateConfig();
  if (!app.features) (app as any).features = {};
  const features = app.features as any;
  if (!features[handler.key]) features[handler.key] = {};
  handler.apply(features[handler.key]);
  app.markModified('features');
  await app.save();
  return { ok: true, data: { ok: true } };
}
