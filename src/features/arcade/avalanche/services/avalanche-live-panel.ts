import type { ContainerBuilder } from 'discord.js';
import type { PanelMessages } from '../../../../shared/discord/panel-messages';

export type PanelRender = () => Promise<ContainerBuilder | null>;

export interface AvalancheLivePanelDeps {
  messages: Pick<PanelMessages, 'post' | 'edit'>;
  channelId: string;
  messageId: string | null;
  onRecreated: (messageId: string) => Promise<void>;
  onError: (error: unknown) => void;
  minIntervalMs: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class AvalancheLivePanel {
  private pending: PanelRender | null = null;
  private draining = false;
  private current: Promise<void> = Promise.resolve();
  private messageId: string | null;

  constructor(private readonly deps: AvalancheLivePanelDeps) {
    this.messageId = deps.messageId;
  }

  get channelId(): string {
    return this.deps.channelId;
  }

  /** Les rendus demandés pendant une édition en cours sont fusionnés : seul le dernier part. */
  refresh(render: PanelRender): Promise<void> {
    this.pending = render;
    if (!this.draining) {
      this.draining = true;
      this.current = this.drain();
    }
    return this.current;
  }

  private async drain(): Promise<void> {
    try {
      while (this.pending) {
        const render = this.pending;
        this.pending = null;
        await this.apply(render);
        if (this.pending && this.deps.minIntervalMs > 0) await (this.deps.sleep ?? defaultSleep)(this.deps.minIntervalMs);
      }
    } finally {
      this.draining = false;
    }
  }

  private async apply(render: PanelRender): Promise<void> {
    try {
      const panel = await render();
      if (!panel) return;
      if (this.messageId && (await this.deps.messages.edit(this.deps.channelId, this.messageId, panel))) return;
      this.messageId = await this.deps.messages.post(this.deps.channelId, panel, { allowedMentions: { parse: [] } });
      await this.deps.onRecreated(this.messageId);
    } catch (error) {
      this.deps.onError(error);
    }
  }
}
