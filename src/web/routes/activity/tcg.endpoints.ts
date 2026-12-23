import type { Client } from 'discord.js';
import { findVisibleMember } from '../../../features/activity/services/activity-members';
import { guildMembers } from '../../../features/activity/services/activity-members.runtime';
import { TcgActivityService, type TcgMemberNames } from '../../../features/tcg/services/tcg-activity.service';
import { TCG_TRADE_MAX_CARDS } from '../../../features/tcg/tcg.types';
import { parseRecycleSelection } from '../../../features/tcg/tcg-selection';
import { tcgPublications } from '../../../features/tcg/services/tcg-boosters.runtime';
import { isTcgRequestId } from '../../../features/tcg/services/tcg-opening.service';
import { TCG_MAX_PURCHASE_QUANTITY } from '../../../features/tcg/services/tcg-purchase.service';
import { getGuildId } from '../../../shared/guild';
import { activityUser, defineActivityEndpoints, requireActivityMember, requireActivityUser } from './activity-endpoints';
import { isObjectIdString } from '../../../shared/utils/mongo';

const OPENING_ID = /^[0-9a-f]{24}$/;
const SOURCES = ['stock', 'transition'] as const;

const TRADE_ID = /^[0-9a-f]{24}$/;
const SNOWFLAKE = /^\d{17,20}$/;
const TRADE_ACTIONS = ['accept', 'refuse', 'cancel'] as const;

const isCardList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length >= 1 && value.length <= TCG_TRADE_MAX_CARDS && value.every(id => isObjectIdString(id));
const isTradeAction = (value: string): value is (typeof TRADE_ACTIONS)[number] => TRADE_ACTIONS.includes(value as (typeof TRADE_ACTIONS)[number]);

function memberNames(client: Client): TcgMemberNames {
  return async userIds => {
    const guild = client.guilds.cache.get(getGuildId());
    const entries = await Promise.all(
      userIds.map(async id => {
        const member = guild?.members.cache.get(id) ?? (await guild?.members.fetch(id).catch(() => null));
        return [id, member?.displayName ?? null] as const;
      }),
    );
    return new Map(entries.filter((entry): entry is readonly [string, string] => entry[1] !== null));
  };
}

const isQuantity = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= TCG_MAX_PURCHASE_QUANTITY;
const isSource = (value: unknown): value is (typeof SOURCES)[number] => SOURCES.includes(value as (typeof SOURCES)[number]);

export default defineActivityEndpoints((router, { client }) => {
  const members = guildMembers(client);
  const player = [requireActivityUser, requireActivityMember(members)];

  router.get('/api/activity/tcg', ...player, async (_req, res) => {
    res.json(await TcgActivityService.summary(getGuildId(), activityUser(res).id));
  });

  const names = memberNames(client);

  router.get('/api/activity/tcg/album', ...player, async (req, res) => {
    const viewer = activityUser(res);
    const requested = req.query.userId;
    const self = { id: viewer.id, displayName: viewer.displayName, self: true };
    if (requested === undefined || requested === '' || requested === viewer.id) {
      res.set('Cache-Control', 'no-store').json(await TcgActivityService.album(getGuildId(), self, null));
      return;
    }
    const member = await findVisibleMember(members, viewer, requested);
    const owner = member ? { id: member.id, displayName: member.displayName, self: false } : self;
    const counter = String(req.query.counter ?? '');
    const release = member && TRADE_ID.test(counter) ? { tradeId: counter, toUserId: viewer.id } : null;
    res.set('Cache-Control', 'no-store').json(await TcgActivityService.album(getGuildId(), owner, member ? null : 'member-unavailable', release));
  });

  router.get('/api/activity/tcg/trades', ...player, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await TcgActivityService.trades(getGuildId(), activityUser(res).id, names));
  });

  router.get('/api/activity/tcg/trades/pending', ...player, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await TcgActivityService.pendingTrades(getGuildId(), activityUser(res).id));
  });

  router.post('/api/activity/tcg/trades', ...player, async (req, res) => {
    const { requestId, toUserId, offered, requested } = req.body ?? {};
    if (!isTcgRequestId(requestId) || typeof toUserId !== 'string' || !SNOWFLAKE.test(toUserId) || !isCardList(offered) || !isCardList(requested)) {
      res.status(400).json({ error: 'Proposition d’échange invalide' });
      return;
    }
    const proposal = { guildId: getGuildId(), fromUserId: activityUser(res).id, toUserId, requestId, offered, requested };
    res.json(await TcgActivityService.propose(client, proposal, names));
  });

  router.post('/api/activity/tcg/trades/:tradeId/:action', ...player, async (req, res) => {
    const tradeId = String(req.params.tradeId);
    const action = String(req.params.action);
    if (!TRADE_ID.test(tradeId)) {
      res.status(404).json({ error: 'Échange inconnu' });
      return;
    }
    const userId = activityUser(res).id;
    if (action === 'counter') {
      const { requestId, offered, requested } = req.body ?? {};
      if (!isTcgRequestId(requestId) || !isCardList(offered) || !isCardList(requested)) {
        res.status(400).json({ error: 'Contre-offre invalide' });
        return;
      }
      res.json(await TcgActivityService.counter(client, getGuildId(), userId, tradeId, { requestId, offered, requested }, names));
      return;
    }
    if (!isTradeAction(action)) {
      res.status(404).json({ error: 'Action inconnue' });
      return;
    }
    res.json(await TcgActivityService.respond(client, getGuildId(), userId, tradeId, action, names));
  });

  router.post('/api/activity/tcg/weekly/claim', ...player, async (_req, res) => {
    res.json(await TcgActivityService.claimWeekly(getGuildId(), activityUser(res).id));
  });

  router.post('/api/activity/tcg/duplicates/recycle', ...player, async (req, res) => {
    const cardIds = parseRecycleSelection(req.body, isObjectIdString);
    if (cardIds === undefined) {
      res.status(400).json({ error: 'Sélection de cartes invalide' });
      return;
    }
    res.json(await TcgActivityService.recycle(getGuildId(), activityUser(res).id, cardIds));
  });

  router.post('/api/activity/tcg/boosters/buy', ...player, async (req, res) => {
    const { boosterId, quantity, requestId } = req.body ?? {};
    if (!isObjectIdString(boosterId) || !isQuantity(quantity) || !isTcgRequestId(requestId)) {
      res.status(400).json({ error: 'Demande d’achat invalide' });
      return;
    }
    res.json(await TcgActivityService.buy(getGuildId(), activityUser(res).id, { boosterId, quantity, requestId }));
  });

  router.post('/api/activity/tcg/boosters/open', ...player, async (req, res) => {
    const { boosterId, source, requestId } = req.body ?? {};
    if (!isObjectIdString(boosterId) || !isSource(source) || !isTcgRequestId(requestId)) {
      res.status(400).json({ error: 'Demande d’ouverture invalide' });
      return;
    }
    res.json(await TcgActivityService.open(getGuildId(), activityUser(res).id, { boosterId, source, requestId }));
  });

  router.post('/api/activity/tcg/openings/:openingId/revealed', ...player, async (req, res) => {
    const openingId = String(req.params.openingId);
    if (!OPENING_ID.test(openingId) || !(await TcgActivityService.ownOpening(openingId, activityUser(res).id))) {
      res.status(404).json({ error: 'Ouverture inconnue' });
      return;
    }
    res.status(202).json({ ok: true });
    void tcgPublications(client)
      .reveal(openingId)
      .catch(error => console.error(`[TCG] publication de l'ouverture ${openingId} :`, error));
  });
});
