import { Types } from 'mongoose';
import { LogService } from '../../../shared/logs/logs.service';
import { TcgAssetRepository } from '../repositories/tcg-asset.repository';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { TcgIllustrationRepository } from '../repositories/tcg-illustration.repository';
import { TcgIllustrationBatchesService } from './tcg-illustration-batches.service';
import { GeminiBatchIllustrationProvider } from './tcg-illustration-gemini.provider';
import { tcgIllustrationImages } from './tcg-illustration.images';
import { unavailableIllustrationProvider, type TcgIllustrationProvider } from './tcg-illustration.provider';
import { SimulatedIllustrationProvider } from './tcg-illustration-simulated.provider';
import { TcgIllustrationStudioService, type TcgIllustrationCards } from './tcg-illustration-studio.service';
import { tcgCatalog, TCG_LOG } from './tcg.runtime';

/** `TCG_ILLUSTRATION_PROVIDER=simulated` pour le développement ; sinon Gemini dès que `GEMINI_API_KEY` est posée. */
export function illustrationProviderFromEnv(env: NodeJS.ProcessEnv = process.env): TcgIllustrationProvider {
  const choice = env.TCG_ILLUSTRATION_PROVIDER?.trim().toLowerCase();
  if (choice === 'simulated') return new SimulatedIllustrationProvider();
  if (choice === 'none') return unavailableIllustrationProvider;
  const key = env.GEMINI_API_KEY?.trim();
  return key ? new GeminiBatchIllustrationProvider(key) : unavailableIllustrationProvider;
}

let provider: TcgIllustrationProvider | null = null;
const sharedProvider = () => (provider ??= illustrationProviderFromEnv());

const cards: TcgIllustrationCards = {
  findCard: (guildId, cardId) => TcgCatalogRepository.findCard(guildId, cardId),
  findSet: (guildId, setId) => TcgCatalogRepository.findSet(guildId, setId),
  uploadImage: (guildId, data) => tcgCatalog().uploadImage(guildId, data, 'illustration'),
  setCardImage: (guildId, cardId, assetId) => tcgCatalog().updateCard(guildId, cardId, { imageAssetId: assetId }),
  assetExists: async (guildId, assetId) => (await TcgAssetRepository.contentType(guildId, assetId)) !== null,
};

const warn = (message: string) => LogService.warning(message, TCG_LOG);

let studio: TcgIllustrationStudioService | null = null;

export function tcgIllustrationStudio(): TcgIllustrationStudioService {
  studio ??= new TcgIllustrationStudioService({ store: TcgIllustrationRepository, provider: sharedProvider(), images: tcgIllustrationImages, cards, now: () => new Date(), warn });
  return studio;
}

let batches: TcgIllustrationBatchesService | null = null;

export function tcgIllustrationBatches(): TcgIllustrationBatchesService {
  batches ??= new TcgIllustrationBatchesService({
    store: TcgIllustrationRepository,
    provider: sharedProvider(),
    images: tcgIllustrationImages,
    newId: () => new Types.ObjectId().toHexString(),
    now: () => new Date(),
    warn,
  });
  return batches;
}
