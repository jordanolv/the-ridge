import { Backpack } from 'lucide-react';
import meta from '../../../src/features/activity/views/inventory.view';
import { Inventory } from '../pages/Inventory';
import { defineView } from './view';

export default defineView(meta, Backpack, ({ session, home, navigate }) => (
  <Inventory session={session} user={home.user} onNavigate={navigate} />
));
