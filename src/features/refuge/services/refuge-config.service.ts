import { EMPTY_PANEL_STATE, REFUGE_TARGET_CHANNELS, type RefugeConfig, type RefugePanelState, type RefugeSettings, type RefugeTargetChannel } from '../refuge.types';
import { KeyedQueue } from '../../../shared/utils/keyed-queue';
import { applySettingsPatch, normalizeStoredSettings } from './refuge-config.rules';
import { panelLayout, panelLayoutErrors } from './refuge-panel.view';

export interface StoredRefugeConfig {
  guildId: string;
  settings: unknown;
  panel: RefugePanelState;
}

export interface RefugeConfigStore {
  find(guildId: string): Promise<StoredRefugeConfig | null>;
  saveSettings(guildId: string, settings: RefugeSettings): Promise<void>;
  savePanel(guildId: string, panel: RefugePanelState): Promise<void>;
  guildsWithPanel(): Promise<string[]>;
}

/** Salons déjà réglés ailleurs (RL, challenges, packs…) utilisés tant que Le Refuge ne les surcharge pas. */
export type RefugeChannelFallbacks = Record<RefugeTargetChannel, () => Promise<string | null>>;

export type ChannelSource = 'refuge' | 'fallback' | 'none';

export interface ResolvedChannel {
  channelId: string | null;
  source: ChannelSource;
}

export class RefugeConfigValidationError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' · '));
  }
}

export class RefugeConfigService {
  private readonly writes = new KeyedQueue();

  constructor(
    private readonly store: RefugeConfigStore,
    private readonly fallbacks?: Partial<RefugeChannelFallbacks>,
  ) {}

  async load(guildId: string): Promise<RefugeConfig> {
    const stored = await this.store.find(guildId);
    return {
      guildId,
      settings: normalizeStoredSettings(stored?.settings),
      panel: stored?.panel ?? { ...EMPTY_PANEL_STATE },
    };
  }

  update(guildId: string, patch: unknown): Promise<RefugeConfig> {
    return this.writes.run(guildId, async () => {
      const current = await this.load(guildId);
      const result = applySettingsPatch(current.settings, patch);
      if (result.ok === false) throw new RefugeConfigValidationError(result.errors);
      const layoutErrors = panelLayoutErrors(panelLayout(result.value));
      if (layoutErrors.length) throw new RefugeConfigValidationError(layoutErrors);
      await this.store.saveSettings(guildId, result.value);
      return { ...current, settings: result.value };
    });
  }

  savePanel(guildId: string, panel: RefugePanelState): Promise<void> {
    return this.store.savePanel(guildId, panel);
  }

  guildsWithPanel(): Promise<string[]> {
    return this.store.guildsWithPanel();
  }

  async targetChannels(settings: RefugeSettings): Promise<Record<RefugeTargetChannel, ResolvedChannel>> {
    const entries = await Promise.all(REFUGE_TARGET_CHANNELS.map(async key => [key, await this.targetChannel(settings, key)] as const));
    return Object.fromEntries(entries) as Record<RefugeTargetChannel, ResolvedChannel>;
  }

  targetChannel(settings: RefugeSettings, target: RefugeTargetChannel): Promise<ResolvedChannel> {
    return this.resolve(settings[target], this.fallbacks?.[target]);
  }

  private async resolve(own: string | null, fallback?: () => Promise<string | null>): Promise<ResolvedChannel> {
    if (own) return { channelId: own, source: 'refuge' };
    const inherited = fallback ? await fallback().catch(() => null) : null;
    return inherited ? { channelId: inherited, source: 'fallback' } : { channelId: null, source: 'none' };
  }
}
