import { KickoffChannelGoneError, KickoffChannelPermissionError, type KickoffChannelGateway } from '../kickoff.ports';
import { KickoffChannelService } from '../services/kickoff-channel.service';
import { KickoffLifecycleService } from '../services/kickoff-lifecycle.service';
import type { KickoffMessage } from '../services/kickoff-channel.views';
import { kickoffHarness } from './kickoff-fakes';

export interface FakeMessage {
  id: string;
  channelId: string;
  json: string;
  edits: number;
}

type FailingOp = 'post' | 'edit' | 'move' | 'lock';

export class FakeChannelGateway implements KickoffChannelGateway<KickoffMessage> {
  readonly channels = new Map<string, { name: string; categoryId: string | null; locked?: boolean }>();
  readonly foreignInCategory = new Map<string, number>();
  readonly messages: FakeMessage[] = [];
  readonly deleted: string[] = [];
  readonly existing = new Set<string>(['announce']);
  categories = new Set<string>(['cat-games', 'cat-kickoff', 'cat-archives']);
  gamesCategory: string | null = 'cat-games';
  denyCreation = false;
  readonly failures: { op: FailingOp; channelId?: string; times: number }[] = [];
  private sequence = 0;

  failOn(op: FailingOp, times = 1, channelId?: string) {
    this.failures.push({ op, channelId, times });
  }

  private maybeFail(op: FailingOp, channelId: string) {
    const failure = this.failures.find(candidate => candidate.op === op && candidate.times > 0 && (!candidate.channelId || candidate.channelId === channelId));
    if (!failure) return;
    failure.times--;
    throw new Error(`Discord indisponible (${op})`);
  }

  async resolveCategory(preferredId: string | null) {
    if (preferredId && this.categories.has(preferredId)) return preferredId;
    return this.gamesCategory;
  }

  async channelsIn(categoryId: string) {
    const ours = [...this.channels.entries()].filter(([id, channel]) => channel.categoryId === categoryId && this.existing.has(id)).map(([id]) => id);
    return [...ours, ...Array.from({ length: this.foreignInCategory.get(categoryId) ?? 0 }, (_, index) => `foreign-${categoryId}-${index}`)];
  }

  async findChannel(name: string) {
    return [...this.channels.entries()].find(([id, channel]) => channel.name === name && this.existing.has(id))?.[0] ?? null;
  }

  async createChannel(name: string, categoryId: string | null) {
    if (this.denyCreation) throw new KickoffChannelPermissionError('il manque au bot la permission Gérer les salons');
    const id = `channel-${++this.sequence}`;
    this.channels.set(id, { name, categoryId });
    this.existing.add(id);
    return id;
  }

  async post(channelId: string, message: KickoffMessage) {
    if (!this.existing.has(channelId)) throw new KickoffChannelGoneError(channelId);
    this.maybeFail('post', channelId);
    const id = `message-${++this.sequence}`;
    this.messages.push({ id, channelId, json: render(message), edits: 0 });
    return id;
  }

  async edit(channelId: string, messageId: string, message: KickoffMessage) {
    if (!this.existing.has(channelId)) throw new KickoffChannelGoneError(channelId);
    this.maybeFail('edit', channelId);
    const found = this.messages.find(candidate => candidate.id === messageId && candidate.channelId === channelId);
    if (!found) return false;
    found.json = render(message);
    found.edits++;
    return true;
  }

  async lock(channelId: string) {
    if (!this.existing.has(channelId)) throw new KickoffChannelGoneError(channelId);
    this.maybeFail('lock', channelId);
    this.channels.get(channelId)!.locked = true;
  }

  async move(channelId: string, categoryId: string) {
    if (!this.existing.has(channelId)) throw new KickoffChannelGoneError(channelId);
    this.maybeFail('move', channelId);
    this.channels.get(channelId)!.categoryId = categoryId;
  }

  async delete(channelId: string) {
    if (!this.existing.has(channelId)) return;
    this.existing.delete(channelId);
    this.deleted.push(channelId);
  }

  removeByHand(channelId: string) {
    this.existing.delete(channelId);
  }

  in(channelId: string): FakeMessage[] {
    return this.messages.filter(message => message.channelId === channelId);
  }
}

export const render = (message: KickoffMessage) => JSON.stringify(message.map(container => container.toJSON()));

export function kickoffChannelHarness(start?: Date) {
  const harness = kickoffHarness(start);
  const gateway = new FakeChannelGateway();
  const warnings: string[] = [];
  let now = start ?? new Date('2026-12-24T10:00:00Z');
  const clock = () => now;
  const channelService = new KickoffChannelService({
    store: harness.channels,
    editions: harness.editions,
    settings: harness.settings,
    gateway,
    now: () => clock(),
    warn: message => void warnings.push(message),
  });
  const lifecycle = new KickoffLifecycleService({
    editions: harness.editions,
    settings: harness.settings,
    prizes: [harness.prizes],
    announcer: channelService,
    now: () => clock(),
    onError: message => void harness.errors.push(message),
  });
  return {
    ...harness,
    lifecycle,
    gateway,
    warnings,
    channelService,
    setNow: (date: Date) => {
      now = date;
      harness.setNow(date);
    },
  };
}
