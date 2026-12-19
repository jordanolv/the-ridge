import { AppConfigService } from '../../features/discord/services/app-config.service';
import RlConfigModel, { RL_CONFIG_KEY } from '../../features/rocket-league/models/rl-config.model';
import type { RefugeChannelFallbacks } from '../../features/refuge/services/refuge-config.service';
import { peakHuntersGateway } from '../peak-hunters';

const generalChannel = (name: string) => async () => (await AppConfigService.getConfig())?.config?.channels?.[name] || null;

export const refugeChannelFallbacks: RefugeChannelFallbacks = {
  activityChannelId: generalChannel('commandes'),
  rocketLeagueChannelId: async () => (await RlConfigModel.findOne({ key: RL_CONFIG_KEY }).lean())?.channelId || null,
  collectionChannelId: () => peakHuntersGateway.activityPacksChannelId(),
  challengesChannelId: generalChannel('challenges'),
};
