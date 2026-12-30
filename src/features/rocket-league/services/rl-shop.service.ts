import {
  PrimeApi,
  PrimePaint,
  PrimeProduct,
  RlConfigStore,
  RlDiscordGateway,
  RlLogger,
  RlShopSnapshotStore,
  ShopLine,
  ShopRenderer,
  ShopSnapshot,
  ShopView,
} from '../rocket-league.types';
import { DEFAULT_SHOP_POST_TIME, PRODUCTS_PER_REQUEST, SHOP_RENDER_CACHE_S, SHOP_RETRY_DELAY_S } from '../rocket-league.constants';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { DEFAULT_CARD_LOOK, type CardLook } from '../../../shared/visual-identity/card-look';
import { describePrimeError } from './prime.client';
import {
  activeItems,
  chunk,
  displayedShops,
  mainRotationEnd,
  parisMinuteOfDay,
  parseShopTime,
  productIdsOf,
  rotationEnd,
  shopSections,
} from './shop.rules';

export interface ShopServiceDeps {
  prime: PrimeApi | null;
  token: string | null;
  config: RlConfigStore;
  snapshots: RlShopSnapshotStore;
  renderer: ShopRenderer;
  images?: { imageFor(line: ShopLine): Promise<Buffer | null> };
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
  cardLook?: (userId: string) => Promise<CardLook>;
}

type PublishOutcome = 'published' | 'empty' | 'failed';
export type ShopPublishOutcome = PublishOutcome | 'no-token' | 'disabled' | 'no-channel' | 'not-due' | 'already-posted';

const RENDER_CACHE_SIZE = 12;

export class RlShopService {
  private readonly rendered = new Map<string, { images: Buffer[]; expiresAt: number }>();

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

  /** `requesterId` : celui qui clique une vitrine, dont le design de carte habille l'image. */
  async view(snapshotId: string, sectionIndex: number, requesterId?: string): Promise<ShopView | null> {
    const snapshot = await this.deps.snapshots.find(snapshotId);
    if (!snapshot?.sections[sectionIndex]) return null;
    return this.render(snapshot, sectionIndex, await this.lookOf(requesterId));
  }

  private async lookOf(requesterId?: string): Promise<CardLook> {
    if (!requesterId || !this.deps.cardLook) return DEFAULT_CARD_LOOK;
    return this.deps.cardLook(requesterId).catch(() => DEFAULT_CARD_LOOK);
  }

  async itemImage(snapshotId: string, sectionIndex: number, itemIndex: number): Promise<Buffer | null> {
    if (!this.deps.images) return null;
    const snapshot = await this.deps.snapshots.find(snapshotId);
    const line = snapshot?.sections[sectionIndex]?.lines[itemIndex];
    if (!line) return null;
    return this.deps.images.imageFor(line);
  }

  private async publish(prime: PrimeApi, channelId: string): Promise<PublishOutcome> {
    try {
      const snapshot = await this.takeSnapshot(prime);
      if (!snapshot) {
        this.deps.log('warning', 'Boutique RL vide', 'Prime n\'a renvoyé aucun objet en vente : nouvel essai dans 15 minutes.');
        return 'empty';
      }
      await this.deps.discord.postShop(channelId, await this.render(snapshot, 0));
      return 'published';
    } catch (error) {
      this.deps.log('error', 'Boutique RL indisponible', `Publication de la boutique échouée : ${describePrimeError(error, this.deps.token)}`);
      return 'failed';
    }
  }

  private async takeSnapshot(prime: PrimeApi): Promise<ShopSnapshot | null> {
    const now = this.deps.now();
    const nowS = Math.floor(now.getTime() / 1000);
    const shops = displayedShops(await prime.getStandardShops(), nowS);
    const active = shops.length ? activeItems(shops, await prime.getShopCatalogue(shops.map((shop) => shop.ID)), nowS) : [];
    if (active.length === 0) return null;

    const [products, paints] = await Promise.all([this.products(prime, productIdsOf(active)), this.paints(prime)]);
    return this.deps.snapshots.save({
      day: toParisDayYMD(now),
      takenAt: nowS,
      endsAt: mainRotationEnd(active) ?? rotationEnd(active),
      sections: shopSections(active, products, paints),
    });
  }

  private async render(snapshot: ShopSnapshot, sectionIndex: number, look: CardLook = DEFAULT_CARD_LOOK): Promise<ShopView> {
    const nowS = Math.floor(this.deps.now().getTime() / 1000);
    const key = `${snapshot.id}:${sectionIndex}:${look}`;
    const cached = this.rendered.get(key);
    if (cached && cached.expiresAt > nowS) return { snapshot, sectionIndex, images: cached.images };

    try {
      const images = await this.deps.renderer.render(snapshot, sectionIndex, nowS, look);
      this.remember(key, images, nowS);
      return { snapshot, sectionIndex, images };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.deps.log('warning', 'Image de la boutique RL', `Rendu de « ${snapshot.sections[sectionIndex].title} » échoué, repli en texte : ${reason}`);
      return { snapshot, sectionIndex, images: null };
    }
  }

  private remember(key: string, images: Buffer[], nowS: number): void {
    this.rendered.delete(key);
    this.rendered.set(key, { images, expiresAt: nowS + SHOP_RENDER_CACHE_S });
    if (this.rendered.size > RENDER_CACHE_SIZE) this.rendered.delete(this.rendered.keys().next().value!);
  }

  private async products(prime: PrimeApi, ids: number[]): Promise<PrimeProduct[]> {
    const pages = await Promise.all(chunk(ids, PRODUCTS_PER_REQUEST).map((page) => prime.getProducts(page)));
    return pages.flat();
  }

  private async paints(prime: PrimeApi): Promise<PrimePaint[]> {
    return prime.getPaints().catch(() => []);
  }
}
