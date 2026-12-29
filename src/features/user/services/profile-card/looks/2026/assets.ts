import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ImageSource } from '../../engine/assets';

export type IconName = 'ridgecoin' | 'level' | 'messages' | 'voice' | 'birthday' | 'joined' | 'chart' | 'logo';

const ICONS: IconName[] = ['ridgecoin', 'level', 'messages', 'voice', 'birthday', 'joined', 'chart', 'logo'];

export const iconSrc = (name: IconName) => `icon:${name}`;

let icons: ImageSource[] | null = null;

export function iconImages(): ImageSource[] {
  icons ??= ICONS.map(name => ({
    src: iconSrc(name),
    data: readFileSync(path.join(process.cwd(), 'assets/profile-card', `${name}.png`)),
  }));
  return icons;
}
