import { Settings } from 'lucide-react';
import meta from '../../../src/features/activity/views/admin.view';
import { Admin } from '../pages/Admin';
import { defineView } from './view';

export default defineView(meta, Settings, ({ session, home, params, navigate }) =>
  home.isAdmin ? <Admin section={params.section} page={params.page} session={session} home={home} navigate={navigate} /> : null,
);
