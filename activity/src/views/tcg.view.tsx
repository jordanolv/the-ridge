import { GalleryHorizontalEnd } from 'lucide-react';
import meta from '../../../src/features/activity/views/tcg.view';
import { Tcg } from '../pages/Tcg';
import { defineView } from './view';

export default defineView(meta, GalleryHorizontalEnd, ({ session, home, params, navigate }) => (
  <Tcg session={session} myId={home.user.id} params={params} navigate={navigate} peakHuntersRetired={home.tcgEnabled} />
));
