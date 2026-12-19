import { PartyPopper } from 'lucide-react';
import meta from '../../../src/features/activity/views/parties.view';
import { Parties } from '../pages/Parties';
import { defineView } from './view';

export default defineView(meta, PartyPopper, ({ session }) => <Parties session={session} />);
