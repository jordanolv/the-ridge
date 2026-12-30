import { defineActivityView } from '../activity-views';

export const MY_PROFILE_VIEW_ID = 'me';
export const MY_PROFILE_SECTIONS = ['bio', 'photos', 'accounts', 'review'] as const;
export type MyProfileSection = (typeof MY_PROFILE_SECTIONS)[number];

export default defineActivityView({
  id: MY_PROFILE_VIEW_ID,
  label: 'Mon profil',
  emoji: '👤',
  order: 50,
  params: ['section'],
  aliases: { photos: { section: 'photos' } },
  panel: false,
});
