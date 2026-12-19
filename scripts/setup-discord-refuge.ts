import dotenv from 'dotenv';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { once } from 'node:events';
import { db } from '../src/shared/db';
import { REFUGE_TARGET_CHANNELS } from '../src/features/refuge/refuge.types';
import { discordRefugeSetupGateway, snapshotGuild } from '../src/features/refuge/services/refuge-setup.discord';
import { parseSetupArgs, SETUP_USAGE } from '../src/features/refuge/services/refuge-setup.planner';
import { runRefugeSetup } from '../src/features/refuge/services/refuge-setup.runner';

dotenv.config();

/** Chargés après l'analyse des arguments : leurs imports chargent tous les modèles et le catalogue des montagnes. */
const loadRuntime = async () => {
  const [{ refugeConfig, refugePanels }, { refugeChannelFallbacks }] = await Promise.all([
    import('../src/features/refuge/services/refuge.runtime'),
    import('../src/shared/refuge/refuge-channel-fallbacks'),
  ]);
  const configuredChannels = async () =>
    Object.fromEntries(await Promise.all(REFUGE_TARGET_CHANNELS.map(async key => [key, await refugeChannelFallbacks[key]().catch(() => null)] as const)));
  return { refugeConfig, refugePanels, configuredChannels };
};

async function main(): Promise<number> {
  const parsed = parseSetupArgs(process.argv.slice(2));
  if (parsed.kind === 'help') {
    console.log(SETUP_USAGE);
    return 0;
  }
  if (parsed.kind === 'error') {
    console.error(`✗ ${parsed.message}\n\n${SETUP_USAGE}`);
    return 1;
  }

  const { MONGODB_URI, DISCORD_TOKEN, GUILD_ID } = process.env;
  if (!MONGODB_URI || !DISCORD_TOKEN) {
    console.error('✗ MONGODB_URI et DISCORD_TOKEN doivent être définis dans .env.');
    return 1;
  }

  const { refugeConfig, refugePanels, configuredChannels } = await loadRuntime();
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  try {
    await db.connect(MONGODB_URI);
    const ready = once(client, Events.ClientReady);
    await client.login(DISCORD_TOKEN);
    await ready;

    return await runRefugeSetup(parsed.options, {
      guilds: () => client.guilds.cache.map(guild => ({ id: guild.id, name: guild.name })),
      envGuildId: GUILD_ID,
      snapshot: async (guildId, knownChannelIds) => snapshotGuild(await client.guilds.fetch(guildId), knownChannelIds),
      loadConfig: guildId => refugeConfig.load(guildId),
      configuredChannels,
      applyDeps: guildId => ({
        gateway: discordRefugeSetupGateway(client.guilds.cache.get(guildId)!),
        config: refugeConfig,
        panels: refugePanels(client),
      }),
      print: text => console.log(text),
    });
  } finally {
    await client.destroy();
    await db.disconnect().catch(() => undefined);
  }
}

main()
  .catch(error => {
    console.error('✗ Erreur inattendue :', error);
    return 1;
  })
  .then(code => process.exit(code));
