import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { TEAM_SIZES } from '../../features/rocket-league/rocket-league.constants';
import { rankSettingsPatch } from '../../features/rocket-league/services/rank-settings.rules';
import { channelChoiceProblem, type RlChannelDirectory } from '../../features/rocket-league/services/rl-channels';
import { parseShopTime } from '../../features/rocket-league/services/shop.rules';
import type { RocketLeagueSettingsView } from './admin-sections.types';

const MAX_MODES = 30;

export async function loadRocketLeagueSettings(): Promise<RocketLeagueSettingsView> {
  const [rl, ranks] = await Promise.all([RlConfigRepository.get(), RlConfigRepository.getRankSettings()]);
  return {
    enabled: rl.enabled,
    channelId: rl.channelId,
    roleId: rl.roleId,
    modes: rl.modes,
    teamSizes: rl.teamSizes,
    shopEnabled: rl.shopEnabled,
    shopChannelId: rl.shopChannelId,
    shopPostTime: rl.shopPostTime,
    ...ranks,
  };
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map(x => x.trim()) : [];

export async function updateRocketLeagueSettings(channels: RlChannelDirectory, body: Record<string, unknown>): Promise<string | null> {
  const channelProblem = await channelChoiceProblem(
    channels,
    { channelId: text(body.channelId), shopChannelId: text(body.shopChannelId) },
    await RlConfigRepository.get(),
  );
  if (channelProblem) return channelProblem;
  const rankSettings = await RlConfigRepository.getRankSettings();
  const rankPatch = rankSettingsPatch(body, rankSettings);
  if (rankPatch.podiumChannelId && rankPatch.podiumChannelId !== rankSettings.podiumChannelId) {
    const podiumProblem = await channels.problemWith(rankPatch.podiumChannelId, 'podium');
    if (podiumProblem) return `Salon du podium : ${podiumProblem}`;
  }
  await RlConfigRepository.update(rankPatch);
  await RlConfigRepository.update({
    ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
    ...(typeof body.shopEnabled === 'boolean' ? { shopEnabled: body.shopEnabled } : {}),
    ...('channelId' in body ? { channelId: text(body.channelId) } : {}),
    ...('roleId' in body ? { roleId: text(body.roleId) } : {}),
    ...('shopChannelId' in body ? { shopChannelId: text(body.shopChannelId) } : {}),
    ...(typeof body.shopPostTime === 'string' && parseShopTime(body.shopPostTime) !== null ? { shopPostTime: body.shopPostTime.trim() } : {}),
    ...('modes' in body ? { modes: [...new Set(strings(body.modes))].slice(0, MAX_MODES) } : {}),
    ...('teamSizes' in body
      ? { teamSizes: Array.isArray(body.teamSizes) ? [...new Set<number>(body.teamSizes.map(Number))].filter(n => TEAM_SIZES.includes(n)) : [] }
      : {}),
  });
  return null;
}
