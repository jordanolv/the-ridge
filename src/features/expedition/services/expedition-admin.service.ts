import { DEFAULT_EXPEDITION_RULES, type ExpeditionRules } from '../expedition.types';
import { patchExpeditionRules } from './expedition.rules';

export interface ExpeditionAdminView {
  rules: ExpeditionRules;
  defaults: ExpeditionRules;
  /** Les tarifs restent une proposition : aucun départ n'est débité. */
  pricesCharged: false;
}

export interface ExpeditionAdminDeps {
  load(guildId: string): Promise<ExpeditionRules>;
  save(guildId: string, rules: ExpeditionRules): Promise<void>;
}

export type ExpeditionAdminUpdate = { ok: true; view: ExpeditionAdminView } | { ok: false; error: string };

const viewOf = (rules: ExpeditionRules): ExpeditionAdminView => ({ rules, defaults: DEFAULT_EXPEDITION_RULES, pricesCharged: false });

export class ExpeditionAdminService {
  constructor(private readonly deps: ExpeditionAdminDeps) {}

  async view(guildId: string): Promise<ExpeditionAdminView> {
    return viewOf(await this.deps.load(guildId));
  }

  /** Une expédition déjà partie garde son tirage : seuls les départs suivants suivent les nouveaux réglages. */
  async update(guildId: string, patch: unknown): Promise<ExpeditionAdminUpdate> {
    const result = patchExpeditionRules(await this.deps.load(guildId), patch);
    if ('error' in result) return { ok: false, error: result.error };
    await this.deps.save(guildId, result.rules);
    return { ok: true, view: viewOf(result.rules) };
  }
}
