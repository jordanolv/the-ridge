import { ShoppingBag } from 'lucide-react';
import meta from '../../../src/features/activity/views/shop.view';
import { Shop } from '../pages/Shop';
import { defineView } from './view';

export default defineView(meta, ShoppingBag, ({ session, home, navigate }) => (
  <Shop session={session} user={home.user} navigate={navigate} />
));
