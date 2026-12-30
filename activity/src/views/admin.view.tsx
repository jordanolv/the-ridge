import { Settings } from 'lucide-react';
import meta from '../../../src/features/activity/views/admin.view';
import { lazyPage } from '../components/LazyPage';
import { defineView } from './view';

const Admin = lazyPage(() => import('../pages/Admin').then(page => page.Admin));

export default defineView(meta, Settings, ({ session, home, params, navigate }) =>
  home.isAdmin ? <Admin section={params.section} page={params.page} session={session} home={home} navigate={navigate} /> : null,
);
