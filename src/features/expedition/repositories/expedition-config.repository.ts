import { DEFAULT_EXPEDITION_RULES, type ExpeditionRules } from '../expedition.types';
import ExpeditionConfigModel from '../models/expedition-config.model';
import { storedExpeditionRules } from '../services/expedition.rules';

export const ExpeditionConfigRepository = {
  async rules(guildId: string): Promise<ExpeditionRules> {
    const doc = await ExpeditionConfigModel.findOne({ guildId }, { rules: 1 }).lean<{ rules?: unknown }>();
    return storedExpeditionRules(DEFAULT_EXPEDITION_RULES, doc?.rules);
  },

  async save(guildId: string, rules: ExpeditionRules): Promise<void> {
    await ExpeditionConfigModel.updateOne({ guildId }, { $set: { rules } }, { upsert: true });
  },
};
