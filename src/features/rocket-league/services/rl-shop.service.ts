import { PrimeApi, PrimePaint, PrimeProduct, RlConfigStore, RlDiscordGateway, RlLogger } from '../rocket-league.types';
import { PRODUCTS_PER_REQUEST } from '../rocket-league.constants';
import { describePrimeError } from './prime.client';
import { activeItems, chunk, featuredShops, productIdsOf, rotationEnd, shopSections, shopSignature } from './shop.rules';

export interface ShopServiceDeps {
  prime: PrimeApi | null;
  token: string | null;
  config: RlConfigStore;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
}

export type ShopPublishOutcome = 'no-token' | 'disabled' | 'no-channel' | 'empty' | 'unchanged' | 'published' | 'failed';

export class RlShopService {
  constructor(private readonly deps: ShopServiceDeps) {}

  async publishIfChanged(options: { force?: boolean } = {}): Promise<ShopPublishOutcome> {
    const { prime, config } = this.deps;
    if (!prime) return 'no-token';
    const settings = await config.get();
    if (!settings.shopEnabled && !options.force) return 'disabled';
    if (!settings.shopChannelId) return 'no-channel';

    const nowS = Math.floor(this.deps.now().getTime() / 1000);
    try {
      const shops = featuredShops(await prime.getStandardShops(), nowS);
      const active = shops.length ? activeItems(shops, await prime.getShopCatalogue(shops.map((shop) => shop.ID)), nowS) : [];
      if (active.length === 0) return 'empty';

      const signature = shopSignature(active);
      if (!options.force && signature === settings.lastShopSignature) return 'unchanged';

      const [products, paints] = await Promise.all([this.products(prime, productIdsOf(active)), this.paints(prime)]);
      await this.deps.discord.postShop(settings.shopChannelId, shopSections(active, products, paints), rotationEnd(active));
      await config.saveShopSignature(signature);
      return 'published';
    } catch (error) {
      this.deps.log('error', 'Boutique RL indisponible', `Publication de la boutique échouée : ${describePrimeError(error, this.deps.token)}`);
      return 'failed';
    }
  }

  private async products(prime: PrimeApi, ids: number[]): Promise<PrimeProduct[]> {
    const pages = await Promise.all(chunk(ids, PRODUCTS_PER_REQUEST).map((page) => prime.getProducts(page)));
    return pages.flat();
  }

  private async paints(prime: PrimeApi): Promise<PrimePaint[]> {
    return prime.getPaints().catch(() => []);
  }
}
