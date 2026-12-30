import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mountainMark } from '../../../../../../shared/visual-identity/marks';
import type { ImageSource } from '../../engine/assets';

type PictureIcon = 'ridgecoin' | 'level' | 'messages' | 'voice' | 'birthday' | 'joined' | 'chart';
export type IconName = PictureIcon | 'logo';

const PICTURE_ICONS: PictureIcon[] = ['ridgecoin', 'level', 'messages', 'voice', 'birthday', 'joined', 'chart'];

export const iconSrc = (name: IconName) => `icon:${name}`;

let icons: ImageSource[] | null = null;

export function iconImages(): ImageSource[] {
  icons ??= [
    ...PICTURE_ICONS.map(name => ({
      src: iconSrc(name),
      data: readFileSync(path.join(process.cwd(), 'assets/profile-card', `${name}.png`)),
    })),
    { src: iconSrc('logo'), data: mountainMark('#FFFFFF') },
  ];
  return icons;
}
