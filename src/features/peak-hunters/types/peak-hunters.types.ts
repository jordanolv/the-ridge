import type { ExpeditionTier, MountainRarity, PackOpenedEvent, PackOrigin } from '../../../shared/peak-hunters/peak-hunters.types';

export type { ExpeditionTier, MountainRarity, PackOpenedEvent, PackOrigin };

export interface RarityConfig {
  label: string;
  emoji: string;
  nameEmoji: string;
  color: number;
  /** Fragments donnés si la montagne est déjà débloquée (doublon) */
  fragmentsOnDuplicate: number;
  /** Poids pour le tirage d'expédition standard (total = 100) */
  expeditionWeight: number;
}

export interface ExpeditionTierConfig {
  label: string;
  emoji: string;
  color: number;
  description: string;
}

export interface RaidRarityConfig {
  hpMultiplier: number;
  durationDaysMin: number;
  durationDaysMax: number;
  baseXp: number;
  baseCoins: number;
}
