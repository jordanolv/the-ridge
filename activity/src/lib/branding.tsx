import { createContext, useContext, type ReactNode } from 'react';
import type { ActivityBranding, ActivityFeatures } from '../../../src/features/activity/activity.types';

export const DEFAULT_ACTIVITY_BRANDING: ActivityBranding = {
  brandName: 'The Ridge',
  displayName: 'Ridgy',
  refugeDefaultName: 'Le Refuge',
  currencyName: 'RidgeCoins',
  currencySymbol: 'RC',
};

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
