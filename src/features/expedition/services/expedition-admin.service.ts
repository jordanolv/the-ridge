import { DEFAULT_EXPEDITION_RULES, type ExpeditionRules } from '../expedition.types';
import { patchExpeditionRules } from './expedition.rules';

export interface ExpeditionAdminView {
  rules: ExpeditionRules;
  defaults: ExpeditionRules;
  /** Vrai seulement sur le bot de test (`EXPEDITION_TEST_DEBIT`) : ailleurs les tarifs sont affichés, jamais débités. */
  pricesCharged: boolean;
}

export interface ExpeditionAdminDeps {
  load(guildId: string): Promise<ExpeditionRules>;
  save(guildId: string, rules: ExpeditionRules): Promise<void>;
  pricesCharged(): boolean;
}

export type ExpeditionAdminUpdate = { ok: true; view: ExpeditionAdminView } | { ok: false; error: string };

export class ExpeditionAdminService {
  constructor(private readonly deps: ExpeditionAdminDeps) {}

  private viewOf(rules: ExpeditionRules): ExpeditionAdminView {
    return { rules, defaults: DEFAULT_EXPEDITION_RULES, pricesCharged: this.deps.pricesCharged() };
  }

  async view(guildId: string): Promise<ExpeditionAdminView> {
    return this.viewOf(await this.deps.load(guildId));
  }

  /** Une expédition déjà partie garde son tirage : seuls les départs suivants suivent les nouveaux réglages. */
  async update(guildId: string, patch: unknown): Promise<ExpeditionAdminUpdate> {
    const result = patchExpeditionRules(await this.deps.load(guildId), patch);
    if ('error' in result) return { ok: false, error: result.error };
    await this.deps.save(guildId, result.rules);
    return { ok: true, view: this.viewOf(result.rules) };
  }
}
