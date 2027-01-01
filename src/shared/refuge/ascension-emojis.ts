import { Events, type Client } from 'discord.js';
import { CHARACTERS, LEGACY_CHARACTERS } from '../../features/ascension/characters';
import { renderClimberBust } from '../ascension/climber-bust.renderer';
import { getGuildId } from '../guild';
import { LogService } from '../logs/logs.service';

const characters = [...CHARACTERS, ...LEGACY_CHARACTERS];
const emojiName = (id: string) => 'asc_' + id.toLowerCase().replace(/[^a-z0-9_]/g, '_');

type EmojiStore = {
  cache: ReadonlyMap<string, { name: string | null; animated: boolean | null; managed: boolean }>;
  create(options: { name: string; attachment: Buffer }): Promise<unknown>;
};

export function characterEmoji(emojis: EmojiStore, id: string): string | undefined {
  const name = emojiName(id);
  for (const [emojiId, emoji] of emojis.cache) {
    if (emoji.name === name && !emoji.animated && !emoji.managed) return `<:${name}:${emojiId}>`;
  }
}

export async function syncAscensionEmojis(emojis: EmojiStore, warn: (message: string) => Promise<unknown>): Promise<void> {
  const existing = [...emojis.cache.values()].filter(emoji => !emoji.animated && !emoji.managed);
  const names = new Set(existing.map(emoji => emoji.name));
  let slots = 50 - existing.length;
  for (const character of characters) {
    const name = emojiName(character.id);
    if (names.has(name)) continue;
    if (slots <= 0) {
      await warn('Limite de 50 émojis statiques atteinte.');
      return;
    }
    try {
      await emojis.create({ name, attachment: renderClimberBust(character.look) });
      names.add(name);
      slots--;
    } catch (error) {
      await warn(`Création de ${name} impossible : ${(error as Error).message}`);
      return;
    }
  }
}

export async function watchAscensionEmojis(client: Client, refresh: () => void): Promise<void> {
  const guild = client.guilds.cache.get(getGuildId());
  if (!guild) return;
  const warn = (message: string) => LogService.warning(message, { feature: 'refuge', title: 'Émojis Ascension' }).catch(() => undefined);
  const sync = () => syncAscensionEmojis(guild.emojis, warn);
  let pending = sync();
  client.on(Events.GuildEmojiDelete, emoji => {
    if (emoji.guild.id !== guild.id || !characters.some(character => emojiName(character.id) === emoji.name)) return;
    pending = pending.then(sync);
    void pending.then(refresh);
  });
  await pending;
}
