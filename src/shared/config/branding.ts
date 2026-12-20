export type EnvSource = Record<string, string | undefined>;

export interface InstanceBranding {
  brandName: string;
  displayName: string;
  refugeDefaultName: string;
  currencyName: string;
  currencySymbol: string;
}

export const DEFAULT_BRANDING: Readonly<InstanceBranding> = {
  brandName: 'The Ridge',
  displayName: 'Ridgy',
  refugeDefaultName: 'Le Refuge',
  currencyName: 'RidgeCoins',
  currencySymbol: 'RC',
};

export function runtimeEnv(): EnvSource {
  return (globalThis as { process?: { env?: EnvSource } }).process?.env ?? {};
}

function readEnv(env: EnvSource, key: string, fallback: string): string {
  const value = env[key]?.trim();
  return value ? value : fallback;
}

export function getBranding(env: EnvSource = runtimeEnv()): InstanceBranding {
  return {
    brandName: readEnv(env, 'BOT_BRAND_NAME', DEFAULT_BRANDING.brandName),
    displayName: readEnv(env, 'BOT_DISPLAY_NAME', DEFAULT_BRANDING.displayName),
    refugeDefaultName: readEnv(env, 'REFUGE_DEFAULT_NAME', DEFAULT_BRANDING.refugeDefaultName),
    currencyName: readEnv(env, 'CURRENCY_NAME', DEFAULT_BRANDING.currencyName),
    currencySymbol: readEnv(env, 'CURRENCY_SYMBOL', DEFAULT_BRANDING.currencySymbol),
  };
}

export function getCurrencyEmojiName(env: EnvSource = runtimeEnv()): string {
  return readEnv(env, 'CURRENCY_EMOJI_NAME', 'ridgecoin');
}

export function getOwnerDiscordId(env: EnvSource = runtimeEnv()): string | undefined {
  return env.OWNER_DISCORD_ID?.trim() || env.OWNER_ID?.trim() || undefined;
}
