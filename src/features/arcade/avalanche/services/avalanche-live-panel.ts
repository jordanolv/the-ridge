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
  now?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class AvalancheLivePanel {
  private pending: PanelRender | null = null;
  private draining = false;
  private current: Promise<void> = Promise.resolve();
  private messageId: string | null;
  private lastAppliedAt = Number.NEGATIVE_INFINITY;
  private finished = false;

  constructor(private readonly deps: AvalancheLivePanelDeps) {
    this.messageId = deps.messageId;
  }

  get channelId(): string {
    return this.deps.channelId;
  }

  refresh(render: PanelRender): Promise<void> {
    if (this.finished) return this.current;
    this.pending = render;
    if (!this.draining) {
      this.draining = true;
      this.current = this.drain();
    }
    return this.current;
  }

  finish(render: PanelRender): Promise<void> {
    const done = this.refresh(render);
    this.finished = true;
    return done;
  }

  private async drain(): Promise<void> {
    try {
      while (this.pending) {
        const wait = this.lastAppliedAt + this.deps.minIntervalMs - this.now();
        if (wait > 0) await (this.deps.sleep ?? defaultSleep)(wait);
        const render = this.pending!;
        this.pending = null;
        await this.apply(render);
        this.lastAppliedAt = this.now();
      }
    } finally {
      this.draining = false;
    }
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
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
