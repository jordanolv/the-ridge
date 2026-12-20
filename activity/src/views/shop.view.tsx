import { ShoppingBag } from 'lucide-react';
import meta from '../../../src/features/activity/views/shop.view';
import { Shop } from '../pages/Shop';
import { defineView } from './view';

export default defineView(meta, ShoppingBag, ({ session, home, params, navigate }) => (
  <Shop session={session} user={home.user} params={params} navigate={navigate} />
));
