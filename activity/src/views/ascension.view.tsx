import { MountainSnow } from 'lucide-react';
import { HOME_VIEW_ID } from '../../../src/features/activity/activity-views';
import meta from '../../../src/features/activity/views/ascension.view';
import { Ascension } from '../pages/Ascension';
import { defineView } from './view';

export default defineView(
  meta,
  MountainSnow,
  ({ session, home, params, navigate, guardLeave }) => <Ascension session={session} me={home.user} params={params} guardLeave={guardLeave} onShop={() => navigate('shop', { section: 'cosmetics' })} onQuit={() => navigate(HOME_VIEW_ID)} />,
  { fullscreen: true },
);
