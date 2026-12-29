import { DEFAULT_EXPEDITION_RULES, type ExpeditionRules } from '../../../src/features/expedition/expedition.types';
import type { ExpeditionAdminView } from '../../../src/features/expedition/services/expedition-admin.service';
import { patchExpeditionRules } from '../../../src/features/expedition/services/expedition.rules';
import { adminCall } from './admin-sections-api';
import type { Session } from './session';

let previewRules: ExpeditionRules = structuredClone(DEFAULT_EXPEDITION_RULES);

const previewView = (): ExpeditionAdminView => ({ rules: structuredClone(previewRules), defaults: DEFAULT_EXPEDITION_RULES, pricesCharged: false });

export function expeditionAdminApi(session: Session) {
  if (session.mode === 'preview') {
    return {
      load: async () => previewView(),
      save: async (rules: ExpeditionRules) => {
        const result = patchExpeditionRules(previewRules, rules);
        if ('error' in result) throw new Error(result.error);
        previewRules = result.rules;
        return previewView();
      },
    };
  }
  return {
    load: () => adminCall<ExpeditionAdminView>(session, 'GET', '/expedition'),
    save: (rules: ExpeditionRules) => adminCall<ExpeditionAdminView>(session, 'PUT', '/expedition', rules),
  };
}
