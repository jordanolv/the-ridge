import { PartyPopper } from 'lucide-react';
import { CommunitySection } from '../community/CommunitySection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'community',
  label: 'Communauté',
  description: 'Soirées communautaires, catalogue Chat Gaming et tests de personnalité.',
  icon: PartyPopper,
  order: 8,
  render: ({ session }) => <CommunitySection session={session} />,
});
