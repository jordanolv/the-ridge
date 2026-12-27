import { Mountain } from 'lucide-react';
import meta from '../../../src/features/activity/views/peak-hunters.view';
import { redirectTarget } from '../lib/view-redirects';
import { Tcg } from '../pages/Tcg';
import { defineView } from './view';

export default defineView(
  meta,
  Mountain,
  ({ session, home, params, navigate }) => (
    <Tcg session={session} myId={home.user.id} params={redirectTarget({ view: meta.id, params }).params} navigate={navigate} peakHuntersRetired={home.tcgEnabled} />
  ),
  { menu: false },
);
