import type { Client } from 'discord.js';

const resolved = new Map<string, string>();

export function customEmoji(name: string, fallback: string): string {
  return resolved.get(name) ?? fallback;
}

export async function loadCustomEmojis(client: Client): Promise<void> {
  resolved.clear();
  const guildId = process.env.GUILD_ID?.trim();
  const guild = guildId ? client.guilds.cache.get(guildId) : undefined;
  if (guild) {
    for (const emoji of guild.emojis.cache.values()) {
      if (emoji.name) resolved.set(emoji.name, emoji.toString());
    }
  }
  const appEmojis = await client.application?.emojis.fetch().catch(() => null);
  if (appEmojis) {
    for (const emoji of appEmojis.values()) {
      if (emoji.name) resolved.set(emoji.name, emoji.toString());
    }
  }
}

export function resetCustomEmojis(): void {
  resolved.clear();
}
