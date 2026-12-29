import { ContainerBuilder, TextDisplayBuilder } from 'discord.js';
import { EXPEDITION_PRIVATE_TTL_MS, type ExpeditionCategory, type ExpeditionRun, type MountainRarity } from '../expedition.types';
import type { ExpeditionService } from './expedition.service';
import { expeditionPicker, expeditionProgress, type ExpeditionComponent, type ExpeditionMountainView, type ExpeditionRarityLabel } from './expedition.view';

export interface ExpeditionPrivateCard {
  components: ExpeditionComponent[];
  /** Carte de suivi : effacée après ce délai. `null` : le choix des catégories reste affiché. */
  expiresAfterMs: number | null;
}

export interface ExpeditionCardDeps {
  service: Pick<ExpeditionService, 'active' | 'launch' | 'rules'>;
  mountain(mountainId: string): ExpeditionMountainView | null;
  rarityLabel(rarity: MountainRarity): ExpeditionRarityLabel;
  now(): number;
}

const UNKNOWN_DESTINATION: ExpeditionMountainView = {
  label: 'Destination inconnue',
  altitude: '',
  countries: '',
  image: '',
  rarity: { label: 'mystère', emoji: '❔' },
  color: 0x4db2f0,
};

export const expeditionNotice = (text: string): ExpeditionComponent[] => [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(text))];

function progressCard(deps: ExpeditionCardDeps, run: ExpeditionRun, justStarted: boolean): ExpeditionPrivateCard {
  const now = deps.now();
  const mountain = deps.mountain(run.draw.mountainId) ?? { ...UNKNOWN_DESTINATION, rarity: deps.rarityLabel(run.draw.rarity) };
  return {
    components: expeditionProgress({ run, mountain, now, disappearsAt: now + EXPEDITION_PRIVATE_TTL_MS, justStarted }),
    expiresAfterMs: EXPEDITION_PRIVATE_TTL_MS,
  };
}

/** Bouton du Refuge : le suivi si une expédition est en cours, sinon le choix direct de la catégorie. */
export async function expeditionEntryCard(deps: ExpeditionCardDeps, guildId: string, userId: string): Promise<ExpeditionPrivateCard> {
  const active = await deps.service.active(guildId, userId);
  if (active) return progressCard(deps, active, false);
  return { components: expeditionPicker(await deps.service.rules(guildId), deps.rarityLabel), expiresAfterMs: null };
}

export async function launchExpeditionCard(deps: ExpeditionCardDeps, guildId: string, userId: string, category: ExpeditionCategory): Promise<ExpeditionPrivateCard> {
  const launch = await deps.service.launch(guildId, userId, category);
  return progressCard(deps, launch.run, launch.status === 'started');
}
