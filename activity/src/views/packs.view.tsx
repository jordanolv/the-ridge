import { Package } from 'lucide-react';
import meta from '../../../src/features/activity/views/packs.view';
import { Packs } from '../pages/Packs';
import { defineView } from './view';

export default defineView(meta, Package, ({ session }) => <Packs session={session} />);
