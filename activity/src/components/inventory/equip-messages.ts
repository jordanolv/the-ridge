import type { EquipThemeFailure, SaveBagLayoutFailure } from '../../../../src/features/activity/inventory.types';

export const EQUIP_FAILURES: Record<EquipThemeFailure, string> = {
  'unknown-theme': 'Ce thème n’est plus disponible.',
  'not-owned': 'Tu ne possèdes plus ce thème. Il est disponible dans la Boutique.',
  'no-account': 'Ton compte doit exister sur le serveur avant de choisir un thème.',
  'not-member': 'Tu dois être membre du serveur pour modifier ton thème /me.',
};

export const LAYOUT_FAILURES: Record<SaveBagLayoutFailure, string> = {
  'invalid-layout': 'Ce rangement n’a pas pu être enregistré.',
  'not-member': 'Tu dois être membre du serveur pour ranger ton sac.',
};
