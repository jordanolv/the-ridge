const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_TIMEOUT_MS = 10_000;

export interface DiscordIdentity {
  id: string;
  username: string;
  displayName: string;
}

interface DiscordUserPayload {
  id: string;
  username: string;
  global_name: string | null;
}

export function discordClientCredentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('DISCORD_CLIENT_ID ou DISCORD_CLIENT_SECRET manquant');
  return { clientId, clientSecret };
}

/** `redirectUri` doit être celui envoyé à `authorize` : l'Activity n'en a pas, le flux web en a un. */
export async function exchangeDiscordCode(code: string, redirectUri?: string): Promise<string | null> {
  const { clientId, clientSecret } = discordClientCredentials();
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code });
  if (redirectUri) body.set('redirect_uri', redirectUri);
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const { access_token } = (await response.json()) as { access_token?: string };
  return access_token ?? null;
}

export async function fetchDiscordIdentity(accessToken: string): Promise<DiscordIdentity | null> {
  const response = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as DiscordUserPayload;
  return { id: payload.id, username: payload.username, displayName: payload.global_name ?? payload.username };
}

export async function revokeDiscordToken(accessToken: string): Promise<void> {
  const { clientId, clientSecret } = discordClientCredentials();
  await fetch(`${DISCORD_API}/oauth2/token/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, token: accessToken, token_type_hint: 'access_token' }),
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
}
