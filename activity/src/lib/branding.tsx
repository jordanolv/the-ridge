import { createContext, useContext, type ReactNode } from 'react';
import type { ActivityBranding, ActivityFeatures } from '../../../src/features/activity/activity.types';

export const DEFAULT_ACTIVITY_BRANDING: ActivityBranding = {
  brandName: 'The Ridge',
  displayName: 'Ridgy',
  refugeDefaultName: 'Le Refuge',
  currencyName: 'RidgeCoins',
  currencySymbol: 'RC',
};

function servedBrandName(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.querySelector<HTMLMetaElement>('meta[name="activity-brand"]')?.content.trim() || undefined;
}

export const BOOT_BRANDING: ActivityBranding = { ...DEFAULT_ACTIVITY_BRANDING, brandName: servedBrandName() ?? DEFAULT_ACTIVITY_BRANDING.brandName };

export const DEFAULT_ACTIVITY_FEATURES: ActivityFeatures = {
  rocketLeague: true,
};

interface InstanceConfigContextValue {
  branding: ActivityBranding;
  features: ActivityFeatures;
}

const InstanceConfigContext = createContext<InstanceConfigContextValue>({
  branding: DEFAULT_ACTIVITY_BRANDING,
  features: DEFAULT_ACTIVITY_FEATURES,
});

export function InstanceConfigProvider({
  branding,
  features,
  children,
}: InstanceConfigContextValue & { children: ReactNode }) {
  return <InstanceConfigContext.Provider value={{ branding, features }}>{children}</InstanceConfigContext.Provider>;
}

export function useBranding(): ActivityBranding {
  return useContext(InstanceConfigContext).branding;
}

export function useInstanceFeatures(): ActivityFeatures {
  return useContext(InstanceConfigContext).features;
}
