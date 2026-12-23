import { SlidersHorizontal } from 'lucide-react';
import { SettingsSection } from '../settings/SettingsSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'settings',
  label: 'Paramètres',
  description: 'Activation des modules, réglages généraux, vocaux, anniversaires, suggestions et leveling.',
  icon: SlidersHorizontal,
  order: 9,
  render: ({ session, navigate }) => <SettingsSection session={session} onNavigateSection={(section) => navigate('admin', { section })} />,
});
