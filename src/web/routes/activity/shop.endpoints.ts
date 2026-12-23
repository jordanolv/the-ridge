import { ActivityShopService } from '../../../features/activity/services/activity-shop.service';
import { isRequestId } from '../../../features/activity/services/pack-opening.service';
import { MAX_QUANTITY } from '../../../shared/shop';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

const ITEM_ID = /^[a-z0-9-]{1,40}$/;
const VARIANT_ID = /^[\w-]{1,32}$/;

function isValidQuantity(value: unknown): value is number | undefined {
  if (value === undefined) return true;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY;
}

function isValidVariant(value: unknown): value is string | undefined {
  if (value === undefined || value === null || value === '') return true;
  return typeof value === 'string' && VARIANT_ID.test(value);
}

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/shop', requireActivityUser, async (_req, res) => {
    res.json(await ActivityShopService.summary(client, activityUser(res).id));
  });

  router.post('/api/activity/shop/buy', requireActivityUser, async (req, res) => {
    const { itemId, variantId, quantity, requestId } = req.body ?? {};
    if (
      typeof itemId !== 'string' ||
      !ITEM_ID.test(itemId) ||
      !isRequestId(requestId) ||
      !isValidQuantity(quantity) ||
      !isValidVariant(variantId)
    ) {
      res.status(400).json({ error: 'Demande d’achat invalide' });
      return;
    }

    res.json(
      await ActivityShopService.buy(client, activityUser(res).id, {
        itemId,
        variantId: typeof variantId === 'string' && variantId.length > 0 ? variantId : undefined,
        quantity,
        requestId,
      }),
    );
  });
});
