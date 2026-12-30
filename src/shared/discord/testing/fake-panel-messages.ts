import assert from 'node:assert/strict';
import { toComponents, type PanelContent, type PanelMessages, type PanelPostOptions } from '../panel-messages';
import { LivePanel } from '../live-panel';

export class FakePanelMessages implements Pick<PanelMessages, 'post' | 'edit'> {
  readonly edits: { messageId: string; panel: PanelContent }[] = [];
  readonly posts: { panel: PanelContent; options?: PanelPostOptions }[] = [];
  readonly existing = new Set<string>();
  private nextId = 1;

  async post(_channelId: string, panel: PanelContent, options?: PanelPostOptions) {
    const id = `msg-${this.nextId++}`;
    this.existing.add(id);
    this.posts.push({ panel, options });
    return id;
  }

  async edit(_channelId: string, messageId: string, panel: PanelContent) {
    if (!this.existing.has(messageId)) return false;
    this.edits.push({ messageId, panel });
    return true;
  }
}

export function fakeLivePanel(messages: FakePanelMessages, messageId: string | null, recreated: string[] = []) {
  return new LivePanel({
    messages,
    channelId: 'jeux',
    messageId,
    minIntervalMs: 0,
    onRecreated: async (id) => void recreated.push(id),
    onError: (err) => assert.fail(String(err)),
  });
}

export const panelText = (panel: PanelContent) => JSON.stringify(toComponents(panel).map((c) => c.toJSON()));
