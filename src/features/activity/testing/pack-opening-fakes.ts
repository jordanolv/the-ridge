import { reservedRecord, type PackOpeningRecord, type PackOpeningStore } from '../services/pack-opening.store';

const tick = () => new Promise(resolve => setImmediate(resolve));

const readyToRetry = (record: PackOpeningRecord, now: Date) => record.nextAttemptAt === null || record.nextAttemptAt <= now;
const leaseExpired = (record: PackOpeningRecord, now: Date) =>
  record.publishStatus === 'publishing' && record.publishLeaseUntil !== null && record.publishLeaseUntil < now;

/** Mêmes garanties que le dépôt Mongo : chaque opération lit et écrit sans être interrompue, comme un `findOneAndUpdate`. */
export function memoryPackOpeningStore() {
  const records = new Map<string, PackOpeningRecord>();
  const copy = (record: PackOpeningRecord): PackOpeningRecord => structuredClone(record);

  const store: PackOpeningStore = {
    async reserve(opening) {
      await tick();
      const existing = [...records.values()].find(r => r.userId === opening.userId && r.requestId === opening.requestId);
      if (existing) return copy(existing);
      records.set(opening.openingId, reservedRecord(opening));
      return null;
    },
    async find(openingId) {
      await tick();
      const record = records.get(openingId);
      return record ? copy(record) : null;
    },
    async settle(openingId, settlement) {
      await tick();
      const record = records.get(openingId);
      if (!record) return;
      if (settlement.state === 'opened') {
        if (record.state !== 'opening' && !(record.state === 'refused' && record.refusal === 'interrupted')) return;
        const publishDeadlineAt =
          record.publishDeadlineAt && record.publishDeadlineAt > settlement.publishDeadlineAt
            ? record.publishDeadlineAt
            : settlement.publishDeadlineAt;
        Object.assign(record, {
          state: 'opened',
          refusal: null,
          cards: settlement.cards,
          publishStatus: 'pending',
          publishDeadlineAt,
          nextRecoveryCheckAt: null,
        });
        return;
      }
      if (record.state !== 'opening') return;
      Object.assign(record, {
        state: 'refused',
        refusal: settlement.refusal,
        nextRecoveryCheckAt: settlement.nextRecoveryCheckAt ?? null,
      });
    },
    async postponeDeadline(openingId, at) {
      await tick();
      const record = records.get(openingId);
      if (
        record &&
        (record.publishStatus === 'pending' || record.state === 'opening') &&
        (!record.publishDeadlineAt || record.publishDeadlineAt < at)
      ) {
        record.publishDeadlineAt = at;
      }
    },
    async markRevealed(openingId, at) {
      await tick();
      const record = records.get(openingId);
      if (!record || record.state !== 'opened' || record.revealedAt !== null) return null;
      record.revealedAt = at;
      return copy(record);
    },
    async claimPublication(openingId, now, leaseUntil) {
      await tick();
      const record = records.get(openingId);
      if (!record || record.state !== 'opened') return null;
      const claimable = (record.publishStatus === 'pending' && readyToRetry(record, now)) || leaseExpired(record, now);
      if (!claimable) return null;
      Object.assign(record, { publishStatus: 'publishing', publishLeaseUntil: leaseUntil, publishAttempts: record.publishAttempts + 1 });
      return copy(record);
    },
    async bindPublicationChannel(openingId, leaseUntil, channelId) {
      await tick();
      const record = records.get(openingId);
      if (!record || record.publishStatus !== 'publishing' || record.publishLeaseUntil?.getTime() !== leaseUntil.getTime() || record.publishChannelId !== null) {
        return false;
      }
      record.publishChannelId = channelId;
      return true;
    },
    async completePublication(openingId, leaseUntil, outcome) {
      await tick();
      const record = records.get(openingId);
      if (!record || record.publishStatus !== 'publishing' || record.publishLeaseUntil?.getTime() !== leaseUntil.getTime()) return false;
      Object.assign(record, {
        publishStatus: outcome.status,
        publishChannelId: outcome.channelId,
        publishLeaseUntil: null,
        publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
        publishError: outcome.status === 'published' ? null : outcome.error,
        nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
      });
      return true;
    },
    async duePublications(now, limit) {
      await tick();
      return [...records.values()]
        .filter(
          r =>
            r.state === 'opened' &&
            ((r.publishStatus === 'pending' && (r.revealedAt !== null || (r.publishDeadlineAt !== null && r.publishDeadlineAt <= now)) && readyToRetry(r, now)) ||
              leaseExpired(r, now)),
        )
        .slice(0, limit)
        .map(r => r.openingId);
    },
    async pendingOpenings(now, limit) {
      await tick();
      const opening = [...records.values()]
        .filter(r => r.state === 'opening')
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .slice(0, limit);
      const interrupted = [...records.values()]
        .filter(
          r =>
            r.state === 'refused' &&
            r.refusal === 'interrupted' &&
            r.nextRecoveryCheckAt !== null &&
            r.nextRecoveryCheckAt <= now,
        )
        .sort((a, b) => a.nextRecoveryCheckAt!.getTime() - b.nextRecoveryCheckAt!.getTime())
        .slice(0, limit);
      return [...opening, ...interrupted].map(copy);
    },
    async scheduleRecoveryCheck(openingId, nextCheckAt) {
      await tick();
      const record = records.get(openingId);
      if (!record || record.state !== 'refused' || record.refusal !== 'interrupted') return;
      record.recoveryChecks += 1;
      record.nextRecoveryCheckAt = nextCheckAt;
    },
  };

  return { store, records };
}

export function fakeClock(start = Date.UTC(2026, 11, 18, 20)) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => void (now += ms),
    sleep: async (ms: number) => {
      now += ms;
      await new Promise(resolve => setTimeout(resolve, 1));
    },
  };
}
