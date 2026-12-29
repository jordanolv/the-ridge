import { EXPEDITION_CATEGORIES, type ExpeditionCategory, type ExpeditionRules, type ExpeditionRun } from '../expedition.types';
import { drawExpedition, type DrawableMountain, type Random } from './expedition-draw';
import { newRunRecord, type ExpeditionRunStore, type NewExpeditionRun } from './expedition.store';

export interface ExpeditionCollection {
  mountains(userId: string): Promise<DrawableMountain[]>;
  owns(userId: string, mountainId: string): Promise<boolean>;
  /** Idempotent : `false` si la montagne y était déjà. */
  unlock(userId: string, mountainId: string, at: Date): Promise<boolean>;
}

export interface ExpeditionRewards {
  /** Versé une seule fois par reçu. */
  credit(userId: string, reward: { fragments: number; boosters: number }, receipt: string): Promise<unknown>;
}

export type ExpeditionDebit = 'debited' | 'funds' | 'voided';

export interface ExpeditionWallet {
  /** Débite une seule fois par départ ; `voided` si la reprise a déjà fermé le débit de ce départ. */
  debit(userId: string, amount: number, runId: string): Promise<ExpeditionDebit>;
  /** Ferme le débit d'un départ en attente, sur le même document que le débit : `paid` s'il était déjà passé. */
  closeUnpaid(userId: string, runId: string): Promise<'paid' | 'voided'>;
  /** Journal économie (`burn`), une fois par départ. */
  logDebit(run: ExpeditionRun): Promise<void>;
  balance(userId: string): Promise<number>;
}

export interface ExpeditionDeps {
  store: ExpeditionRunStore;
  wallet: ExpeditionWallet;
  /** Bot de test seulement : en production le tarif reste affiché à titre indicatif. */
  chargePrices: boolean;
  rules(guildId: string): Promise<ExpeditionRules>;
  collection: ExpeditionCollection;
  rewards: ExpeditionRewards;
  random: Random;
  now(): number;
  newRunId(): string;
  reportFailure(run: ExpeditionRun, error: unknown): Promise<void>;
}

export type ExpeditionLaunch =
  | { status: 'started' | 'busy'; run: ExpeditionRun }
  | { status: 'funds'; category: ExpeditionCategory; price: number; balance: number };

const LAUNCH_ATTEMPTS = 3;
const SETTLE_BATCH = 20;
/** Délai laissé au départ pour confirmer son débit avant que la reprise ne tranche. */
export const EXPEDITION_PAYMENT_GRACE_MS = 60_000;

export const expeditionReceipt = (runId: string) => `expedition:${runId}`;

export class ExpeditionService {
  constructor(private readonly deps: ExpeditionDeps) {}

  active(guildId: string, userId: string): Promise<ExpeditionRun | null> {
    return this.deps.store.active(guildId, userId);
  }

  rules(guildId: string): Promise<ExpeditionRules> {
    return this.deps.rules(guildId);
  }

  get chargesPrices(): boolean {
    return this.deps.chargePrices;
  }

  balance(userId: string): Promise<number> {
    return this.deps.wallet.balance(userId);
  }

  /** Le tirage est fait et figé au départ : un redémarrage ou un rejeu du retour ne retire rien. */
  async launch(guildId: string, userId: string, category: ExpeditionCategory): Promise<ExpeditionLaunch> {
    if (!EXPEDITION_CATEGORIES.includes(category)) throw new Error(`Catégorie d'expédition inconnue : ${category}`);
    for (let attempt = 0; attempt < LAUNCH_ATTEMPTS; attempt++) {
      const active = await this.deps.store.active(guildId, userId);
      if (active) return { status: 'busy', run: active };

      const rules = (await this.deps.rules(guildId))[category];
      const draw = drawExpedition(rules, await this.deps.collection.mountains(userId), this.deps.random);
      const startedAt = this.deps.now();
      const run: NewExpeditionRun = {
        runId: this.deps.newRunId(),
        guildId,
        userId,
        category,
        startedAt: new Date(startedAt),
        endsAt: new Date(startedAt + rules.durationMinutes * 60_000),
        draw,
        price: this.deps.chargePrices ? Math.max(0, rules.proposedPrice) : 0,
      };
      if (!(await this.deps.store.start(run))) continue;
      return run.price > 0 ? this.pay(newRunRecord(run)) : { status: 'started', run: newRunRecord(run) };
    }
    throw new Error('Départ en expédition en conflit, réessayer');
  }

  /**
   * L'emplacement est pris avant le débit : un double clic ne débite qu'une fois. Une erreur laisse le départ en
   * `paying`, que `reconcilePayments` confirme si le débit est passé, sinon annule sans rien débiter.
   */
  private async pay(run: ExpeditionRun): Promise<ExpeditionLaunch> {
    const debit = await this.deps.wallet.debit(run.userId, run.price, run.runId);
    if (debit !== 'debited') {
      await this.deps.store.cancelPayment(run.runId, debit === 'funds' ? 'funds' : 'abandoned', new Date(this.deps.now()));
      if (debit === 'voided') throw new Error('Départ annulé par la reprise avant son débit, réessayer');
      return { status: 'funds', category: run.category, price: run.price, balance: await this.deps.wallet.balance(run.userId) };
    }
    await this.deps.store.confirmPayment(run.runId, new Date(this.deps.now()));
    await this.logPayment(run);
    return { status: 'started', run: (await this.deps.store.find(run.runId)) ?? { ...run, status: 'active' } };
  }

  private async logPayment(run: ExpeditionRun): Promise<void> {
    try {
      await this.deps.wallet.logDebit(run);
      await this.deps.store.markPaymentLogged(run.runId);
    } catch (error) {
      await this.deps.reportFailure(run, error);
    }
  }

  /** Reprise des départs restés sans issue (crash, erreur) et des journaux de débit manquants. */
  async reconcilePayments(): Promise<number> {
    const now = new Date(this.deps.now());
    const graceStart = new Date(now.getTime() - EXPEDITION_PAYMENT_GRACE_MS);
    let resolved = 0;
    for (const run of await this.deps.store.unpaid(graceStart, SETTLE_BATCH)) {
      try {
        const paid = (await this.deps.wallet.closeUnpaid(run.userId, run.runId)) === 'paid';
        if (paid ? await this.deps.store.confirmPayment(run.runId, now) : await this.deps.store.cancelPayment(run.runId, 'abandoned', now)) resolved++;
      } catch (error) {
        await this.deps.reportFailure(run, error);
      }
    }
    for (const run of await this.deps.store.unloggedPayments(graceStart, SETTLE_BATCH)) await this.logPayment(run);
    return resolved;
  }

  async settleDue(): Promise<number> {
    let settled = 0;
    for (const run of await this.deps.store.due(new Date(this.deps.now()), SETTLE_BATCH)) {
      try {
        if (await this.settle(run)) settled++;
      } catch (error) {
        await this.deps.reportFailure(run, error);
      }
    }
    return settled;
  }

  /**
   * Chaque étape se rejoue sans effet : la nouveauté est figée avant d'écrire la collection, la montagne n'est
   * poussée qu'une fois, les gains passent par un reçu, et l'emplacement n'est libéré qu'à la fin.
   */
  async settle(run: ExpeditionRun): Promise<boolean> {
    const { userId, draw, runId } = run;
    if (run.arrivedNew === null) await this.deps.store.fixArrival(runId, !(await this.deps.collection.owns(userId, draw.mountainId)));
    await this.deps.collection.unlock(userId, draw.mountainId, run.endsAt);
    const boosters = draw.booster ? 1 : 0;
    if (draw.fragments > 0 || boosters > 0) await this.deps.rewards.credit(userId, { fragments: draw.fragments, boosters }, expeditionReceipt(runId));
    return this.deps.store.settle(runId, new Date(this.deps.now()));
  }
}
