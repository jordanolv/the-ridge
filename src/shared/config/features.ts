import { runtimeEnv, type EnvSource } from './branding';

export interface InstanceFeatures {
  rocketLeague: boolean;
}

export function parseFeatureFlag(raw: string | undefined, defaultValue = true): boolean {
  if (raw === undefined) return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (normalized === 'false' || normalized === '0' || normalized === 'off' || normalized === 'no') return false;
  if (normalized === 'true' || normalized === '1' || normalized === 'on' || normalized === 'yes') return true;
  return defaultValue;
}

export function isRocketLeagueEnabled(env: EnvSource = runtimeEnv()): boolean {
  return parseFeatureFlag(env.FEATURE_ROCKET_LEAGUE, true);
}

export function getInstanceFeatures(env: EnvSource = runtimeEnv()): InstanceFeatures {
  return {
    rocketLeague: isRocketLeagueEnabled(env),
  };
}

export function isActivityHost(hostname: string, env: EnvSource = runtimeEnv()): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return false;
  const configured = (env.ACTIVITY_HOST ?? '')
    .split(',')
    .map((host: string) => host.trim().toLowerCase())
    .filter(Boolean);
  if (configured.includes(normalized)) return true;
  return normalized.startsWith('activity');
}
