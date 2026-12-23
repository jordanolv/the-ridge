import { AppConfigService } from '../../features/discord/services/app-config.service';
import RlConfigModel, { RL_CONFIG_KEY } from '../../features/rocket-league/models/rl-config.model';
import type { RefugeChannelFallbacks } from '../../features/refuge/services/refuge-config.service';
import { peakHuntersGateway } from '../peak-hunters';
import { isRocketLeagueEnabled } from '../config/features';

const generalChannel = (name: string) => async () => (await AppConfigService.getConfig())?.config?.channels?.[name] || null;

export const refugeChannelFallbacks: RefugeChannelFallbacks = {
  activityChannelId: generalChannel('commandes'),
  rocketLeagueChannelId: async () => (isRocketLeagueEnabled() ? (await RlConfigModel.findOne({ key: RL_CONFIG_KEY }).lean())?.channelId || null : null),
  collectionChannelId: () => peakHuntersGateway.activityPacksChannelId(),
  challengesChannelId: generalChannel('challenges'),
};
