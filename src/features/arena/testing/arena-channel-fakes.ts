import { ArenaChannelGoneError, ArenaChannelPermissionError, type ArenaChannelAccess, type ArenaChannelGateway, type ArenaChannelLayout } from '../arena.ports';
import { ArenaChannelService } from '../services/arena-channel.service';
import { ArenaLifecycleService } from '../services/arena-lifecycle.service';
import type { ArenaMessage } from '../services/arena-channel.views';
import type { AnyDiscipline, ArenaDiscipline } from '../discipline';
import { findDiscipline } from '../disciplines';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import type { KickoffProfile, KickoffSettings } from '../modules/rocket-league/rocket-league.types';
import { disciplineHarness } from './arena-fakes';

export interface FakeMessage {
  id: string;
  channelId: string;
  json: string;
  edits: number;
  postedAt: Date;
}

type FailingOp = 'post' | 'post-lost-ack' | 'edit' | 'move' | 'lock' | 'create' | 'find' | 'delete';

export class FakeChannelGateway implements ArenaChannelGateway<ArenaMessage> {
  readonly channels = new Map<string, { name: string; categoryId: string | null; access?: ArenaChannelAccess; locked?: boolean }>();
  readonly createdCategories = new Map<string, { name: string; anchorId: string | null }>();
  denyCategory = false;
  clock: () => Date = () => new Date();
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

  async findChannel(name: string, categoryId?: string | null) {
    return (
      [...this.channels.entries()].find(([id, channel]) => channel.name === name && this.existing.has(id) && (categoryId === undefined || channel.categoryId === categoryId))?.[0] ?? null
    );
  }

  async findCategory(name: string) {
    return [...this.createdCategories.entries()].find(([id, category]) => category.name === name && this.existing.has(id))?.[0] ?? null;
  }

  async createCategory(name: string, anchorId: string | null) {
    if (this.denyCategory) throw new ArenaChannelPermissionError('il manque au bot la permission Gérer les salons');
    const id = `category-${++this.sequence}`;
    this.createdCategories.set(id, { name, anchorId });
    this.categories.add(id);
    this.existing.add(id);
    return id;
  }

  async createChannel(name: string, categoryId: string | null, access?: ArenaChannelAccess) {
    if (this.denyCreation) throw new ArenaChannelPermissionError('il manque au bot la permission Gérer les salons');
    if (categoryId && !this.existing.has(categoryId) && this.createdCategories.has(categoryId)) throw new Error('catégorie introuvable');
    this.maybeFail('create', name);
    const id = `channel-${++this.sequence}`;
    this.channels.set(id, { name, categoryId, ...(access ? { access } : {}) });
    this.existing.add(id);
    return id;
  }

  async findMessageWithButton(channelId: string, customId: string) {
    if (!this.existing.has(channelId)) throw new ArenaChannelGoneError(channelId);
    this.maybeFail('find', channelId);
    const marker = `"custom_id":${JSON.stringify(customId)}`;
    const found = this.in(channelId).find(message => message.json.includes(marker));
    return found ? { messageId: found.id, postedAt: found.postedAt } : null;
  }

  async post(channelId: string, message: ArenaMessage) {
    if (!this.existing.has(channelId)) throw new ArenaChannelGoneError(channelId);
    this.maybeFail('post', channelId);
    const id = `message-${++this.sequence}`;
    this.messages.push({ id, channelId, json: render(message), edits: 0, postedAt: this.clock() });
    this.maybeFail('post-lost-ack', channelId);
    return id;
  }

  async edit(channelId: string, messageId: string, message: ArenaMessage) {
    if (!this.existing.has(channelId)) throw new ArenaChannelGoneError(channelId);
    this.maybeFail('edit', channelId);
    const found = this.messages.find(candidate => candidate.id === messageId && candidate.channelId === channelId);
    if (!found) return false;
    found.json = render(message);
    found.edits++;
    return true;
  }

  async lock(channelId: string) {
    if (!this.existing.has(channelId)) throw new ArenaChannelGoneError(channelId);
    this.maybeFail('lock', channelId);
    this.channels.get(channelId)!.locked = true;
  }

  async move(channelId: string, categoryId: string) {
    if (!this.existing.has(channelId)) throw new ArenaChannelGoneError(channelId);
    this.maybeFail('move', channelId);
    this.channels.get(channelId)!.categoryId = categoryId;
  }

  async delete(channelId: string) {
    if (!this.existing.has(channelId)) return;
    this.maybeFail('delete', channelId);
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

export const render = (message: ArenaMessage) => JSON.stringify(message.map(container => container.toJSON()));

export function arenaChannelHarness<Profile = KickoffProfile, Settings = KickoffSettings>(
  start?: Date,
  discipline: ArenaDiscipline<Profile, Settings> = rocketLeague as unknown as ArenaDiscipline<Profile, Settings>,
  layout: ArenaChannelLayout = 'category',
) {
  const harness = disciplineHarness<Profile, Settings>({ discipline, start });
  const gateway = new FakeChannelGateway();
  const warnings: string[] = [];
  let now = start ?? new Date('2026-12-24T10:00:00Z');
  const clock = () => now;
  gateway.clock = clock;
  const channelService = new ArenaChannelService({
    store: harness.channels,
    async resolve(editionId) {
      const edition = await harness.editions.byId(editionId);
      return edition ? { edition, discipline: discipline as AnyDiscipline, settings: await harness.settings.get() } : null;
    },
    disciplineOf: id => findDiscipline(id, [discipline as AnyDiscipline]),
    gateway,
    now: () => clock(),
    warn: message => void warnings.push(message),
    layout,
  });
  const lifecycle = new ArenaLifecycleService<Profile, Settings>({
    discipline,
    editions: harness.editions,
    launches: harness.editions,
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
    now: clock,
    setNow: (date: Date) => {
      now = date;
      harness.setNow(date);
    },
  };
}
