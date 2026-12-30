import { BotClient } from '../../../bot/client';
import { LogService } from '../../../shared/logs/logs.service';
import { refugeSelfRoleDirectory } from '../../../shared/refuge/refuge-self-roles.source';
import { refugeConfig } from '../services/refuge.runtime';
import { discordSelfRoleLookup } from './refuge-roles.discord';
import { refugeRolesInteractionHandler } from './refuge-roles.interaction';
import { RefugeRolesService } from './refuge-roles.service';

const client = () => BotClient.getInstance();
const LOG = { feature: 'refuge', title: 'Mes rôles' };

export const refugeRoles = new RefugeRolesService({ directory: refugeSelfRoleDirectory(client), ...discordSelfRoleLookup(client) });

export const handleRefugeRolesInteraction = refugeRolesInteractionHandler({
  service: refugeRoles,
  enabled: async guildId => (await refugeConfig.load(guildId)).settings.actions.roles.enabled,
  warn: message => LogService.warning(message, LOG),
  error: message => LogService.error(message, LOG),
});
