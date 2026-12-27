import type { ContainerBuilder } from 'discord.js';
import type { PanelMessages } from '../../../../shared/discord/panel-messages';

export interface PanelFrame<T> {
  panel: ContainerBuilder;
  shown: T;
}

export type PanelRender<T> = () => Promise<PanelFrame<T> | null>;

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

/** `refresh` rend ce que montre le premier panneau rendu *après* l'appel, ou null s'il n'a pas pu être affiché. */
export class AvalancheLivePanel<T> {
  private pending: PanelRender<T> | null = null;
  private waiters: ((shown: T | null) => void)[] = [];
  private draining = false;
  private messageId: string | null;
  private lastAppliedAt = Number.NEGATIVE_INFINITY;
  private finished = false;

  constructor(private readonly deps: AvalancheLivePanelDeps) {
    this.messageId = deps.messageId;
  }

  get channelId(): string {
    return this.deps.channelId;
  }

  refresh(render: PanelRender<T>): Promise<T | null> {
    if (this.finished) return Promise.resolve(null);
    const shown = new Promise<T | null>((resolve) => this.waiters.push(resolve));
    this.pending = render;
    if (!this.draining) {
      this.draining = true;
      void this.drain();
    }
    return shown;
  }

  finish(render: PanelRender<T>): Promise<T | null> {
    const shown = this.refresh(render);
    this.finished = true;
    return shown;
  }

  private async drain(): Promise<void> {
    try {
      while (this.pending) {
        const wait = this.lastAppliedAt + this.deps.minIntervalMs - this.now();
        if (wait > 0) await (this.deps.sleep ?? defaultSleep)(wait);
        const render = this.pending!;
        const waiters = this.waiters;
        this.pending = null;
        this.waiters = [];
        const shown = await this.apply(render);
        this.lastAppliedAt = this.now();
        for (const resolve of waiters) resolve(shown);
      }
    } finally {
      this.draining = false;
    }
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private async apply(render: PanelRender<T>): Promise<T | null> {
    try {
      const frame = await render();
      if (!frame) return null;
      if (this.messageId && (await this.deps.messages.edit(this.deps.channelId, this.messageId, frame.panel))) return frame.shown;
      this.messageId = await this.deps.messages.post(this.deps.channelId, frame.panel, { allowedMentions: { parse: [] } });
      await this.deps.onRecreated(this.messageId).catch(this.deps.onError);
      return frame.shown;
    } catch (error) {
      this.deps.onError(error);
      return null;
    }
  }
}
