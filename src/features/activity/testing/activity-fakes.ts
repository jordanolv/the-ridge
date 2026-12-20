import { PermissionFlagsBits } from 'discord.js';
import type { BotClient } from '../../../bot/client';

export const GUILD = '111111111111111111';
export const VOICE = '222222222222222222';
export const SECRET = '333333333333333333';
/** Un membre du serveur à l'identifiant Discord réaliste, un bot, et quelqu'un qui n'est pas sur le serveur. */
export const MEMBER = '444444444444444444';
export const BOT = '555555555555555555';
export const STRANGER = '666666666666666666';

/** Membre configuré comme admin dans l'env (`ADMIN_USER_IDS`), sans permission Discord. */
export const CONFIGURED_ADMIN = '777777777777777777';

/**
 * `intrus` et `STRANGER` ont un compte Discord valide mais ne sont pas sur le serveur.
 * `ada` a la permission Administrator, `gerant` Gérer le serveur.
 */
const TOKENS: Record<string, string> = {
  'jeton-alice': 'alice',
  'jeton-bob': 'bob',
  'jeton-eve': 'eve',
  'jeton-intrus': 'intrus',
  'jeton-ada': 'ada',
  'jeton-gerant': 'gerant',
  'jeton-configure': CONFIGURED_ADMIN,
  'jeton-etranger': STRANGER,
};

/** `i-voc` : le salon vocal où tout le monde est ; `i-secret` : un salon que seule alice voit. */
const INSTANCES: Record<string, { channel: string; users: string[] }> = {
  'i-voc': { channel: VOICE, users: ['alice', 'bob', 'eve'] },
  'i-secret': { channel: SECRET, users: ['alice'] },
};

export const realFetch = globalThis.fetch;

/** Discord ne répond qu'aux jetons ci-dessus ; le reste du réseau passe tel quel. */
export function stubDiscordIdentity(): void {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://discord.com/api/v10/users/@me')) return realFetch(input, init);
    const token = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '';
    const id = TOKENS[token];
    return id ? Response.json({ id, username: id, global_name: null }) : new Response('{}', { status: 401 });
  }) as typeof fetch;
}

const MEMBERS: Record<string, { displayName: string; bot: boolean; permissions?: bigint[] }> = {
  alice: { displayName: 'Alice', bot: false },
  bob: { displayName: 'Bob', bot: false },
  eve: { displayName: 'Eve', bot: false },
  ada: { displayName: 'Ada', bot: false, permissions: [PermissionFlagsBits.Administrator] },
  gerant: { displayName: 'Gérant', bot: false, permissions: [PermissionFlagsBits.ManageGuild] },
  [CONFIGURED_ADMIN]: { displayName: 'Owner', bot: false },
  [MEMBER]: { displayName: 'Zoé', bot: false },
  [BOT]: { displayName: 'Robot', bot: true },
};

function memberOf(id: string) {
  const member = MEMBERS[id];
  if (!member) throw new Error('Unknown Member');
  const granted = member.permissions ?? [];
  return { id, displayName: member.displayName, user: { id, username: id, bot: member.bot }, permissions: { has: (flag: bigint) => granted.includes(flag) } };
}

/** Comme `guild.members.fetch` : un membre par identifiant, ou tout le serveur sans argument. */
async function fetchMember(id?: string) {
  if (id === undefined) return new Map(Object.keys(MEMBERS).map(memberId => [memberId, memberOf(memberId)]));
  return memberOf(id);
}

const channelFor = (channelId: string) => ({
  permissionsFor: (member: { id: string }) => ({ has: () => channelId !== SECRET || member.id === 'alice' }),
});

export const fakeActivityClient = {
  application: { id: 'app' },
  ws: { ping: 42 },
  uptime: 3_600_000,
  isReady: () => true,
  rest: {
    async get(route: string) {
      const instance = INSTANCES[route.split('/').pop()!];
      if (!instance) throw new Error('indisponible');
      return { location: { guild_id: GUILD, channel_id: instance.channel }, users: instance.users };
    },
  },
  users: { fetch: async (id: string) => ({ id, username: id, globalName: MEMBERS[id]?.displayName ?? null }) },
  guilds: {
    cache: new Map([
      [
        GUILD,
        {
          name: 'The Ridge',
          memberCount: 8,
          members: { fetch: fetchMember, cache: new Map() },
          roles: { cache: new Map() },
          channels: { cache: new Map([VOICE, SECRET].map(id => [id, channelFor(id)])), fetch: async () => null },
        },
      ],
    ]),
  },
} as unknown as BotClient;
