import { Mountain } from 'lucide-react';
import meta from '../../../src/features/activity/views/peak-hunters.view';
import { PeakHunters } from '../pages/PeakHunters';
import { defineView } from './view';

export default defineView(meta, Mountain, ({ session, params, navigate }) => <PeakHunters session={session} params={params} navigate={navigate} />);
