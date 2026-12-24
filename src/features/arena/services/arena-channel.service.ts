import {
  DISCORD_CATEGORY_LIMIT,
  ArenaChannelGoneError,
  type ArenaAnnouncement,
  type ArenaAnnouncer,
  type ArenaChannelGateway,
  type ArenaChannelPatch,
  type ArenaChannelRecord,
  type ArenaChannelStore,
  type ArenaEditionRecord,
} from '../arena.ports';
import { DEFAULT_CHANNEL_SETTINGS } from '../arena.rules';
import type { ArenaAdminChannel, ArenaAdminSettings, ArenaEditionStatus } from '../arena.types';
import type { AnyDiscipline } from '../discipline';
import { awardsMessage, drawMessage, arenaChannelName, stepMessages, trackerMessage, type ArenaMessage } from './arena-channel.views';
import { arenaAnnouncement } from './arena.views';

export interface ArenaChannelContext {
  edition: ArenaEditionRecord;
  discipline: AnyDiscipline;
  settings: ArenaAdminSettings;
}

export interface ArenaChannelDeps {
  store: ArenaChannelStore;
  resolve: (editionId: string) => Promise<ArenaChannelContext | null>;
  disciplineOf: (id: string) => AnyDiscipline | null;
  gateway: ArenaChannelGateway<ArenaMessage>;
  now: () => Date;
  warn: (message: string) => Promise<void> | void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_ARCHIVE_ATTEMPTS = 3;
const TERMINAL: readonly ArenaEditionStatus[] = ['finished', 'cancelled'];

const signatureOf = (message: ArenaMessage) => JSON.stringify(message.map(container => container.toJSON()));

export interface ChannelAnnouncement {
  key: string;
  message: ArenaMessage;
}

const chunked = (key: string, messages: readonly ArenaMessage[]): ChannelAnnouncement[] =>
  messages.map((message, index) => ({ key: index === 0 ? key : `${key}:${index + 1}`, message }));

export function channelAnnouncements(edition: ArenaEditionRecord, discipline: AnyDiscipline): ChannelAnnouncement[] {
  const announcements: ChannelAnnouncement[] = [{ key: 'open', message: [arenaAnnouncement('open', edition, discipline)] }];
  if (edition.rounds.length > 0) announcements.push({ key: 'draw', message: drawMessage(edition, discipline) });
  for (const round of edition.rounds.filter(candidate => candidate.resolved)) announcements.push(...chunked(`step:${round.index}`, stepMessages(edition, discipline, round.index)));
  if (edition.status === 'finished') announcements.push({ key: 'awards', message: awardsMessage(edition, discipline) });
  if (edition.status === 'cancelled') announcements.push({ key: 'cancelled', message: [arenaAnnouncement('cancelled', edition, discipline)] });
  return announcements;
}

export function adminChannel(record: ArenaChannelRecord | null): ArenaAdminChannel | null {
  if (!record) return null;
  const channelId = record.mode === 'dedicated' ? record.channelId : null;
  const reason = record.fallbackReason;
  if (record.deletedAt) return { status: 'deleted', channelId, reason };
  if (record.archivedAt) return { status: 'archived', channelId, reason };
  if (record.lostAt) return { status: 'lost', channelId, reason };
  return { status: record.mode, channelId, reason };
}

export function channelDeleteAt(record: ArenaChannelRecord, settings: Pick<ArenaAdminSettings, 'channel'>): Date | null {
  if (record.mode !== 'dedicated' || !record.archivedAt || record.deletedAt || record.lostAt) return null;
  const days = settings.channel.deleteAfterDays;
  return days > 0 ? new Date(record.archivedAt.getTime() + days * DAY_MS) : null;
}

class ChannelSession {
  constructor(
    public record: ArenaChannelRecord,
    readonly discipline: AnyDiscipline,
    readonly settings: ArenaAdminSettings,
  ) {}

  get ownsChannel(): boolean {
    return this.record.mode === 'dedicated' && !this.record.lostAt && Boolean(this.record.channelId);
  }

  get target(): string | null {
    return this.ownsChannel ? this.record.channelId : this.settings.announceChannelId;
  }
}

export class ArenaChannelService implements ArenaAnnouncer {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly warned = new Set<string>();

  constructor(private readonly deps: ArenaChannelDeps) {}

  announce(kind: ArenaAnnouncement, edition: ArenaEditionRecord, settings: ArenaAdminSettings): Promise<void> {
    const discipline = this.deps.disciplineOf(edition.discipline);
    if (!discipline) return Promise.reject(new Error(`Discipline inconnue : ${edition.discipline}`));
    return this.serialized(edition.id, () => this.publish(kind, edition, discipline, settings));
  }

  async sync(): Promise<void> {
    for (const record of await this.deps.store.maintained()) {
      await this.serialized(record.editionId, () => this.maintain(record.editionId)).catch(error =>
        this.warnOnce(`sync:${record.editionId}:${(error as Error).message}`, `Salon de l’Arène non mis à jour, nouvel essai dans 5 minutes : ${(error as Error).message}`),
      );
    }
  }

  private async publish(kind: ArenaAnnouncement, edition: ArenaEditionRecord, discipline: AnyDiscipline, settings: ArenaAdminSettings): Promise<void> {
    const record = (await this.deps.store.byEdition(edition.id)) ?? (kind === 'open' ? await this.setup(edition, discipline, settings) : null);
    if (!record) {
      if (settings.announceChannelId) await this.deps.gateway.post(settings.announceChannelId, [arenaAnnouncement(kind, edition, discipline)]);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, discipline, settings), edition);
  }

  private async bringUpToDate(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    if (session.record.mode === 'creating') await this.createChannel(session, edition, true);
    if (!session.record.tracker) await this.refreshTrackerSafely(session, edition);
    await this.postMissing(session, edition);
    if (!TERMINAL.includes(edition.status)) return this.refreshTracker(session, edition);
    await this.refreshTrackerSafely(session, edition);
    await this.archive(session, edition);
  }

  private refreshTrackerSafely(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    return this.refreshTracker(session, edition).catch(error => this.warnOnce(`tracker:${edition.id}`, `Suivi de l’édition #${edition.number} non publié : ${(error as Error).message}`));
  }

  private async postMissing(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const { editionId } = session.record;
    for (const { key, message } of channelAnnouncements(edition, session.discipline)) {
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

  private async setup(edition: ArenaEditionRecord, discipline: AnyDiscipline, settings: ArenaAdminSettings): Promise<ArenaChannelRecord | null> {
    if (!settings.channel.enabled) return null;
    const record: ArenaChannelRecord = {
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
    const session = new ChannelSession(record, discipline, settings);
    await this.createChannel(session, edition, false);
    return session.record;
  }

  private async createChannel(session: ChannelSession, edition: ArenaEditionRecord, resuming: boolean): Promise<void> {
    const name = arenaChannelName(edition, session.discipline);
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
      await this.deps.warn(`Catégorie pleine (${DISCORD_CATEGORY_LIMIT} salons) : l’ancien salon <#${record.channelId}> d’une édition de l’Arène est supprimé pour faire de la place.`);
      excess--;
    }
    if (excess > 0) throw new Error(`la catégorie est pleine (${DISCORD_CATEGORY_LIMIT} salons) et aucun ancien salon de l’Arène n’y est archivé`);
  }

  private async maintain(editionId: string): Promise<void> {
    const record = await this.deps.store.byEdition(editionId);
    if (!record || record.deletedAt) return;
    const context = await this.deps.resolve(editionId);
    if (record.archivedAt || !context) {
      const deleteAt = channelDeleteAt(record, context?.settings ?? { channel: DEFAULT_CHANNEL_SETTINGS });
      if (deleteAt && this.deps.now() >= deleteAt) await this.deleteChannel(record);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, context.discipline, context.settings), context.edition);
  }

  private async refreshTracker(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const message = trackerMessage(edition, session.discipline, Boolean(session.record.archivedAt));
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

  private async post(session: ChannelSession, message: ArenaMessage): Promise<{ channelId: string; messageId: string } | 'gone' | null> {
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
      if (!(error instanceof ArenaChannelGoneError) || !owned) throw error;
      await this.markLost(session);
      return 'gone';
    }
  }

  private async markLost(session: ChannelSession): Promise<void> {
    const now = this.deps.now();
    const patch: ArenaChannelPatch = session.record.archivedAt ? { lostAt: now, deletedAt: now } : { lostAt: now, tracker: null };
    await this.patch(session, patch);
    if (session.record.deletedAt) return;
    await this.deps.warn(
      session.settings.announceChannelId
        ? `Le salon du tournoi <#${session.record.channelId}> a été supprimé : la suite part dans <#${session.settings.announceChannelId}>.`
        : `Le salon du tournoi <#${session.record.channelId}> a été supprimé et aucun salon d’annonce n’est réglé : plus rien n’est publié.`,
    );
  }

  private async pointToChannel(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const announceId = session.settings.announceChannelId;
    if (!session.ownsChannel || !announceId || announceId === session.record.channelId) return;
    try {
      await this.deps.gateway.post(announceId, [arenaAnnouncement('open', edition, session.discipline, session.record.channelId!)]);
    } catch (error) {
      await this.deps.warn(`Annonce de l’édition #${edition.number} non publiée dans <#${announceId}> : ${(error as Error).message}`);
    }
  }

  private async archive(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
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

  private async moveToArchive(session: ChannelSession, edition: ArenaEditionRecord, categoryId: string): Promise<boolean> {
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

  private async deleteChannel(record: ArenaChannelRecord): Promise<void> {
    try {
      await this.deps.gateway.delete(record.channelId!);
    } catch (error) {
      await this.warnOnce(`delete:${record.editionId}`, `Salon <#${record.channelId}> non supprimé, nouvel essai dans 5 minutes : ${(error as Error).message}`);
      return;
    }
    await this.deps.store.update(record.editionId, { deletedAt: this.deps.now() });
  }

  private async patch(session: ChannelSession, patch: ArenaChannelPatch): Promise<void> {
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
