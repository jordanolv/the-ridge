import type { RefugeConfigService } from './refuge-config.service';
import type { PanelOutcome, RefugePanelService } from './refuge-panel.service';
import { configPatchFields, isPlanned, type ChannelRef, type PlannedChannelKey, type PlannedOverwrite, type RefugeSetupPlan, type SetupConfigField, type SetupStep } from './refuge-setup.planner';

export interface RefugeSetupGateway {
  createCategory(name: string): Promise<string>;
  createTextChannel(name: string, parentId: string | null): Promise<string>;
  renameChannel(channelId: string, name: string): Promise<void>;
  editOverwrites(channelId: string, overwrites: PlannedOverwrite[]): Promise<void>;
}

export interface RefugeSetupDeps {
  gateway: RefugeSetupGateway;
  config: Pick<RefugeConfigService, 'update'>;
  panels: Pick<RefugePanelService, 'publishOrUpdatePanel'>;
}

export interface SetupStepReport {
  step: SetupStep;
  channelId: string;
}

export interface RefugeSetupReport {
  steps: SetupStepReport[];
  configWritten: Partial<Record<SetupConfigField, string>>;
  panelChannelId: string | null;
  panel: PanelOutcome | null;
}

export class RefugeSetupApplyError extends Error {
  constructor(
    readonly report: RefugeSetupReport,
    readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

export async function applyRefugeSetupPlan(plan: RefugeSetupPlan, deps: RefugeSetupDeps): Promise<RefugeSetupReport> {
  const created = new Map<PlannedChannelKey, string>();
  const resolve = (ref: ChannelRef | null): string | null => {
    if (!ref) return null;
    if (!isPlanned(ref)) return ref.id;
    const id = created.get(ref.planned);
    if (!id) throw new Error(`Salon « ${ref.name} » attendu mais pas encore créé.`);
    return id;
  };
  const report: RefugeSetupReport = { steps: [], configWritten: {}, panelChannelId: null, panel: null };

  const runStep = async (step: SetupStep): Promise<string> => {
    switch (step.kind) {
      case 'create-category': {
        const id = await deps.gateway.createCategory(step.name);
        created.set(step.key, id);
        return id;
      }
      case 'create-text-channel': {
        const id = await deps.gateway.createTextChannel(step.name, resolve(step.parent));
        created.set(step.key, id);
        return id;
      }
      case 'rename-channel':
        await deps.gateway.renameChannel(step.channel.id, step.name);
        return step.channel.id;
      case 'edit-overwrites': {
        const id = resolve(step.channel)!;
        await deps.gateway.editOverwrites(id, step.overwrites);
        return id;
      }
    }
  };

  try {
    for (const step of plan.steps) report.steps.push({ step, channelId: await runStep(step) });

    const patch = Object.fromEntries(configPatchFields(plan).map(decision => [decision.field, resolve(decision.next)]));
    if (Object.keys(patch).length) {
      await deps.config.update(plan.guild.id, patch);
      report.configWritten = patch;
    }
    report.panelChannelId = resolve(plan.panel.channel);
    report.panel = await deps.panels.publishOrUpdatePanel(plan.guild.id);
    return report;
  } catch (error) {
    throw new RefugeSetupApplyError(report, error);
  }
}
