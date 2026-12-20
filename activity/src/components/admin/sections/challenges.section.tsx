import { Flag } from 'lucide-react';
import { ChallengesSection } from '../challenges/ChallengesSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'challenges',
  label: 'Challenges',
  description: 'Création et suivi des relais quotidiens, paliers collectifs et validation des preuves.',
  icon: Flag,
  order: 3,
  render: ({ session }) => <ChallengesSection session={session} />,
});
