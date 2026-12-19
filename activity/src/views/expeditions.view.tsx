import { Compass } from 'lucide-react';
import meta from '../../../src/features/activity/views/expeditions.view';
import { Expeditions } from '../pages/Expeditions';
import { defineView } from './view';

export default defineView(meta, Compass, ({ session, navigate }) => <Expeditions session={session} navigate={navigate} />);
