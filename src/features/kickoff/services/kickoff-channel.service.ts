import {
  DISCORD_CATEGORY_LIMIT,
  KickoffChannelGoneError,
  type KickoffAnnouncement,
  type KickoffAnnouncer,
  type KickoffChannelGateway,
  type KickoffChannelPatch,
  type KickoffChannelRecord,
  type KickoffChannelStore,
  type KickoffEditionRecord,
  type KickoffEditionStore,
  type KickoffSettingsStore,
} from '../kickoff.ports';
import type { KickoffAdminChannel, KickoffAdminSettings, KickoffEditionStatus } from '../kickoff.types';
import { awardsMessage, drawMessage, kickoffChannelName, stepMessages, trackerMessage, type KickoffMessage } from './kickoff-channel.views';
import { kickoffAnnouncement } from './kickoff.views';

export interface KickoffChannelDeps {
  store: KickoffChannelStore;
  editions: Pick<KickoffEditionStore, 'byId'>;
  settings: KickoffSettingsStore;
  gateway: KickoffChannelGateway<KickoffMessage>;
  now: () => Date;
  warn: (message: string) => Promise<void> | void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_ARCHIVE_ATTEMPTS = 3;
const TERMINAL: readonly KickoffEditionStatus[] = ['finished', 'cancelled'];

const signatureOf = (message: KickoffMessage) => JSON.stringify(message.map(container => container.toJSON()));

export interface ChannelAnnouncement {
  key: string;
  message: KickoffMessage;
}

const chunked = (key: string, messages: readonly KickoffMessage[]): ChannelAnnouncement[] =>
  messages.map((message, index) => ({ key: index === 0 ? key : `${key}:${index + 1}`, message }));

export function channelAnnouncements(edition: KickoffEditionRecord): ChannelAnnouncement[] {
  const announcements: ChannelAnnouncement[] = [{ key: 'open', message: [kickoffAnnouncement('open', edition)] }];
  if (edition.rounds.length > 0) announcements.push({ key: 'draw', message: drawMessage(edition) });
  for (const round of edition.rounds.filter(candidate => candidate.resolved)) announcements.push(...chunked(`step:${round.index}`, stepMessages(edition, round.index)));
  if (edition.status === 'finished') announcements.push({ key: 'awards', message: awardsMessage(edition) });
  if (edition.status === 'cancelled') announcements.push({ key: 'cancelled', message: [kickoffAnnouncement('cancelled', edition)] });
  return announcements;
}

export function adminChannel(record: KickoffChannelRecord | null): KickoffAdminChannel | null {
  if (!record) return null;
  const channelId = record.mode === 'dedicated' ? record.channelId : null;
  const reason = record.fallbackReason;
  if (record.deletedAt) return { status: 'deleted', channelId, reason };
  if (record.archivedAt) return { status: 'archived', channelId, reason };
  if (record.lostAt) return { status: 'lost', channelId, reason };
  return { status: record.mode, channelId, reason };
}

export function channelDeleteAt(record: KickoffChannelRecord, settings: KickoffAdminSettings): Date | null {
  if (record.mode !== 'dedicated' || !record.archivedAt || record.deletedAt || record.lostAt) return null;
  const days = settings.channel.deleteAfterDays;
  return days > 0 ? new Date(record.archivedAt.getTime() + days * DAY_MS) : null;
}

class ChannelSession {
  constructor(
    public record: KickoffChannelRecord,
    readonly settings: KickoffAdminSettings,
  ) {}

  get ownsChannel(): boolean {
    return this.record.mode === 'dedicated' && !this.record.lostAt && Boolean(this.record.channelId);
  }

  get target(): string | null {
    return this.ownsChannel ? this.record.channelId : this.settings.announceChannelId;
  }
}

export class KickoffChannelService implements KickoffAnnouncer {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly warned = new Set<string>();

  constructor(private readonly deps: KickoffChannelDeps) {}

  announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<void> {
    return this.serialized(edition.id, () => this.publish(kind, edition, settings));
  }

  async sync(): Promise<void> {
    const settings = await this.deps.settings.get();
    for (const record of await this.deps.store.maintained()) {
      await this.serialized(record.editionId, () => this.maintain(record.editionId, settings)).catch(error =>
        this.warnOnce(`sync:${record.editionId}:${(error as Error).message}`, `Salon de la Kickoff non mis à jour, nouvel essai dans 5 minutes : ${(error as Error).message}`),
      );
    }
  }

  private async publish(kind: KickoffAnnouncement, edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<void> {
    const record = (await this.deps.store.byEdition(edition.id)) ?? (kind === 'open' ? await this.setup(edition, settings) : null);
    if (!record) {
      if (settings.announceChannelId) await this.deps.gateway.post(settings.announceChannelId, [kickoffAnnouncement(kind, edition)]);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, settings), edition);
  }

  private async bringUpToDate(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    if (session.record.mode === 'creating') await this.createChannel(session, edition, true);
    if (!session.record.tracker) await this.refreshTrackerSafely(session, edition);
    await this.postMissing(session, edition);
    if (!TERMINAL.includes(edition.status)) return this.refreshTracker(session, edition);
    await this.refreshTrackerSafely(session, edition);
    await this.archive(session, edition);
  }

  private refreshTrackerSafely(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    return this.refreshTracker(session, edition).catch(error => this.warnOnce(`tracker:${edition.id}`, `Suivi de l’édition #${edition.number} non publié : ${(error as Error).message}`));
  }

  private async postMissing(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const { editionId } = session.record;
    for (const { key, message } of channelAnnouncements(edition)) {
      if (session.record.posted.includes(key) || !(await this.deps.store.claim(editionId, key))) continue;
      try {
        await this.post(session, message);
      } catch (error) {
        await this.deps.store.release(editionId, key);
        throw error;
      }
      session.record = { ...session.record, posted: [...session.record.posted, key] };
      if (key === 'open') await this.pointToChannel(session, edition);
    }
  }

  private async setup(edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<KickoffChannelRecord | null> {
    if (!settings.channel.enabled) return null;
    const record: KickoffChannelRecord = {
      editionId: edition.id,
      mode: 'creating',
      channelId: null,
      tracker: null,
      posted: [],
      fallbackReason: null,
      archiveAttempts: 0,
      lostAt: null,
      archivedAt: null,
      deletedAt: null,
      createdAt: this.deps.now(),
    };
    if (!(await this.deps.store.create(record))) return this.deps.store.byEdition(edition.id);
    const session = new ChannelSession(record, settings);
    await this.createChannel(session, edition, false);
    return session.record;
  }

  private async createChannel(session: ChannelSession, edition: KickoffEditionRecord, resuming: boolean): Promise<void> {
    const name = kickoffChannelName(edition);
    try {
      const adopted = resuming ? await this.deps.gateway.findChannel(name) : null;
      const channelId = adopted ?? (await this.createInCategory(session, name));
      await this.patch(session, { mode: 'dedicated', channelId });
    } catch (error) {
      const reason = (error as Error).message;
      const fallback = session.settings.announceChannelId ? 'le tournoi se suit dans le salon des annonces' : 'aucun salon d’annonce n’est réglé, rien ne sera publié';
      await this.deps.warn(`Salon de l’édition #${edition.number} non créé (${reason}) : ${fallback}.`);
      await this.patch(session, { mode: 'fallback', fallbackReason: reason });
    }
  }

  private async createInCategory(session: ChannelSession, name: string): Promise<string> {
    const categoryId = await this.deps.gateway.resolveCategory(session.settings.channel.categoryId);
    if (categoryId) await this.makeRoom(categoryId);
    return this.deps.gateway.createChannel(name, categoryId);
  }

  private async makeRoom(categoryId: string): Promise<void> {
    const inCategory = new Set(await this.deps.gateway.channelsIn(categoryId));
    let excess = inCategory.size - DISCORD_CATEGORY_LIMIT + 1;
    if (excess <= 0) return;
    const oldest = (await this.deps.store.maintained())
      .filter(record => record.archivedAt && record.mode === 'dedicated' && record.channelId && inCategory.has(record.channelId))
      .sort((left, right) => left.archivedAt!.getTime() - right.archivedAt!.getTime());
    for (const record of oldest) {
      if (excess <= 0) break;
      await this.deps.gateway.delete(record.channelId!);
      await this.deps.store.update(record.editionId, { deletedAt: this.deps.now() });
      await this.deps.warn(`Catégorie pleine (${DISCORD_CATEGORY_LIMIT} salons) : l’ancien salon <#${record.channelId}> de la Kickoff est supprimé pour faire de la place.`);
      excess--;
    }
    if (excess > 0) throw new Error(`la catégorie est pleine (${DISCORD_CATEGORY_LIMIT} salons) et aucun ancien salon de la Kickoff n’y est archivé`);
  }

  private async maintain(editionId: string, settings: KickoffAdminSettings): Promise<void> {
    const record = await this.deps.store.byEdition(editionId);
    if (!record || record.deletedAt) return;
    const session = new ChannelSession(record, settings);
    if (record.archivedAt) {
      const deleteAt = channelDeleteAt(record, settings);
      if (deleteAt && this.deps.now() >= deleteAt) await this.deleteChannel(session);
      return;
    }
    const edition = await this.deps.editions.byId(editionId);
    if (edition) await this.bringUpToDate(session, edition);
  }

  private async refreshTracker(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const message = trackerMessage(edition, Boolean(session.record.archivedAt));
    const signature = signatureOf(message);
    const { tracker, deletedAt } = session.record;
    const target = session.target;
    if (!target || deletedAt) return;
    if (tracker?.channelId === target) {
      if (tracker.signature === signature) return;
      const edited = await this.onChannel(session, () => this.deps.gateway.edit(target, tracker.messageId, message));
      if (edited === true) {
        await this.patch(session, { tracker: { ...tracker, signature } });
        return;
      }
      if (session.record.archivedAt) return;
      if (edited === 'gone') return this.refreshTracker(session, edition);
    }
    const posted = await this.post(session, message);
    if (posted) await this.patch(session, { tracker: posted === 'gone' ? null : { channelId: posted.channelId, messageId: posted.messageId, signature } });
  }

  private async post(session: ChannelSession, message: KickoffMessage): Promise<{ channelId: string; messageId: string } | 'gone' | null> {
    const target = session.target;
    if (!target || session.record.deletedAt) return null;
    const messageId = await this.onChannel(session, () => this.deps.gateway.post(target, message));
    if (messageId !== 'gone') return { channelId: target, messageId };
    return (await this.post(session, message)) ?? 'gone';
  }

  private async onChannel<T>(session: ChannelSession, action: () => Promise<T>): Promise<T | 'gone'> {
    const owned = session.ownsChannel;
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof KickoffChannelGoneError) || !owned) throw error;
      await this.markLost(session);
      return 'gone';
    }
  }

  private async markLost(session: ChannelSession): Promise<void> {
    const now = this.deps.now();
    const patch: KickoffChannelPatch = session.record.archivedAt ? { lostAt: now, deletedAt: now } : { lostAt: now, tracker: null };
    await this.patch(session, patch);
    if (session.record.deletedAt) return;
    await this.deps.warn(
      session.settings.announceChannelId
        ? `Le salon du tournoi <#${session.record.channelId}> a été supprimé : la suite part dans <#${session.settings.announceChannelId}>.`
        : `Le salon du tournoi <#${session.record.channelId}> a été supprimé et aucun salon d’annonce n’est réglé : plus rien n’est publié.`,
    );
  }

  private async pointToChannel(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const announceId = session.settings.announceChannelId;
    if (!session.ownsChannel || !announceId || announceId === session.record.channelId) return;
    try {
      await this.deps.gateway.post(announceId, [kickoffAnnouncement('open', edition, session.record.channelId!)]);
    } catch (error) {
      await this.deps.warn(`Annonce de l’édition #${edition.number} non publiée dans <#${announceId}> : ${(error as Error).message}`);
    }
  }

  private async archive(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    if (session.record.archivedAt) return;
    const channelId = session.record.channelId!;
    if (session.ownsChannel) {
      await this.onChannel(session, () => this.deps.gateway.lock(channelId)).catch(error =>
        this.warnOnce(`lock:${edition.id}`, `Salon <#${channelId}> non reverrouillé à la fin de l’édition #${edition.number} (${(error as Error).message}) : il reste en lecture seule depuis sa création.`),
      );
    }
    const archiveCategoryId = session.settings.channel.archiveCategoryId;
    if (session.ownsChannel && archiveCategoryId && !(await this.moveToArchive(session, edition, archiveCategoryId))) return;
    await this.patch(session, { archivedAt: this.deps.now() });
    await this.refreshTracker(session, edition);
  }

  private async moveToArchive(session: ChannelSession, edition: KickoffEditionRecord, categoryId: string): Promise<boolean> {
    const channelId = session.record.channelId!;
    try {
      await this.makeRoom(categoryId);
      await this.onChannel(session, () => this.deps.gateway.move(channelId, categoryId));
      return true;
    } catch (error) {
      const attempts = session.record.archiveAttempts + 1;
      await this.patch(session, { archiveAttempts: attempts });
      const reason = (error as Error).message;
      if (attempts < MAX_ARCHIVE_ATTEMPTS) {
        await this.warnOnce(`archive:${edition.id}`, `Salon <#${channelId}> de l’édition #${edition.number} non déplacé dans la catégorie d’archive (${reason}), nouvel essai dans 5 minutes.`);
        return false;
      }
      await this.deps.warn(`Salon <#${channelId}> de l’édition #${edition.number} non déplacé après ${attempts} essais (${reason}) : archivé sur place.`);
      return true;
    }
  }

  private async deleteChannel(session: ChannelSession): Promise<void> {
    try {
      await this.deps.gateway.delete(session.record.channelId!);
    } catch (error) {
      await this.warnOnce(`delete:${session.record.editionId}`, `Salon <#${session.record.channelId}> non supprimé, nouvel essai dans 5 minutes : ${(error as Error).message}`);
      return;
    }
    await this.patch(session, { deletedAt: this.deps.now() });
  }

  private async patch(session: ChannelSession, patch: KickoffChannelPatch): Promise<void> {
    session.record = { ...session.record, ...patch };
    await this.deps.store.update(session.record.editionId, patch);
  }

  private async warnOnce(key: string, message: string): Promise<void> {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    await this.deps.warn(message);
  }

  private serialized<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    const settled = run.catch(() => undefined);
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return run;
  }
}
