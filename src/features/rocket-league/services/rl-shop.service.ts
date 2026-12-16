import { PrimeApi, PrimePaint, PrimeProduct, RlConfigStore, RlDiscordGateway, RlLogger, ShopSection } from '../rocket-league.types';
import { DEFAULT_SHOP_POST_TIME, PRODUCTS_PER_REQUEST, SHOP_RETRY_DELAY_S } from '../rocket-league.constants';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { describePrimeError } from './prime.client';
import {
  activeItems,
  chunk,
  featuredShops,
  parisMinuteOfDay,
  parseShopTime,
  productIdsOf,
  rotationEnd,
  shopSections,
  topLine,
} from './shop.rules';

export interface ShopServiceDeps {
  prime: PrimeApi | null;
  token: string | null;
  config: RlConfigStore;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
}

type PublishOutcome = 'published' | 'empty' | 'failed';
export type ShopPublishOutcome = PublishOutcome | 'no-token' | 'disabled' | 'no-channel' | 'not-due' | 'already-posted';

export class RlShopService {
  constructor(private readonly deps: ShopServiceDeps) {}

  async tick(): Promise<ShopPublishOutcome> {
    const { prime, config } = this.deps;
    if (!prime) return 'no-token';
    const settings = await config.get();
    if (!settings.shopEnabled) return 'disabled';
    if (!settings.shopChannelId) return 'no-channel';

    const now = this.deps.now();
    const postAt = parseShopTime(settings.shopPostTime) ?? parseShopTime(DEFAULT_SHOP_POST_TIME)!;
    if (parisMinuteOfDay(now) < postAt) return 'not-due';

    const nowS = Math.floor(now.getTime() / 1000);
    if (!(await config.claimShopDay(toParisDayYMD(now), nowS))) return 'already-posted';
    const outcome = await this.publish(prime, settings.shopChannelId);
    if (outcome !== 'published') await config.releaseShopDay(nowS + SHOP_RETRY_DELAY_S);
    return outcome;
  }

  async publishNow(): Promise<ShopPublishOutcome> {
    const { prime } = this.deps;
    if (!prime) return 'no-token';
    const settings = await this.deps.config.get();
    if (!settings.shopChannelId) return 'no-channel';
    return this.publish(prime, settings.shopChannelId);
  }

  private async publish(prime: PrimeApi, channelId: string): Promise<PublishOutcome> {
    const now = this.deps.now();
    const nowS = Math.floor(now.getTime() / 1000);
    try {
      const shops = featuredShops(await prime.getStandardShops(), nowS);
      const active = shops.length ? activeItems(shops, await prime.getShopCatalogue(shops.map((shop) => shop.ID)), nowS) : [];
      if (active.length === 0) {
        this.deps.log('warning', 'Boutique RL vide', 'Prime n\'a renvoyé aucun objet en vente : nouvel essai dans 15 minutes.');
        return 'empty';
      }

      const [products, paints] = await Promise.all([this.products(prime, productIdsOf(active)), this.paints(prime)]);
      const sections = shopSections(active, products, paints);
      await this.deps.discord.postShop(channelId, {
        day: toParisDayYMD(now),
        endsAt: rotationEnd(active),
        sections,
        thumbnails: await this.thumbnails(prime, sections),
      });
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

  private async thumbnails(prime: PrimeApi, sections: ShopSection[]): Promise<(Buffer | null)[]> {
    return Promise.all(sections.map((section) => {
      const top = topLine(section.lines);
      return top?.productId ? prime.getProductThumbnail(top.productId, top.paintId).catch(() => null) : null;
    }));
  }
}
