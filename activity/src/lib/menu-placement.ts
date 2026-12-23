export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type MenuSide = 'right' | 'left' | 'bottom' | 'top';

export interface MenuPlacement {
  side: MenuSide;
  left: number;
  top: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));

export function placeBeside(anchor: Box, menu: Size, area: Box, gap = 8, margin = 8): MenuPlacement {
  const right = anchor.left + anchor.width;
  const bottom = anchor.top + anchor.height;
  const minLeft = area.left + margin;
  const minTop = area.top + margin;
  const maxLeft = area.left + area.width - margin - menu.width;
  const maxTop = area.top + area.height - margin - menu.height;
  const besideTop = clamp(anchor.top, minTop, maxTop);
  const stackedLeft = clamp(anchor.left, minLeft, maxLeft);

  if (right + gap <= maxLeft) return { side: 'right', left: right + gap, top: besideTop };
  if (anchor.left - gap - menu.width >= minLeft) return { side: 'left', left: anchor.left - gap - menu.width, top: besideTop };
  if (bottom + gap <= maxTop) return { side: 'bottom', left: stackedLeft, top: bottom + gap };
  if (anchor.top - gap - menu.height >= minTop) return { side: 'top', left: stackedLeft, top: anchor.top - gap - menu.height };

  const roomBelow = area.top + area.height - bottom;
  const roomAbove = anchor.top - area.top;
  return roomBelow >= roomAbove
    ? { side: 'bottom', left: stackedLeft, top: clamp(bottom + gap, minTop, maxTop) }
    : { side: 'top', left: stackedLeft, top: clamp(anchor.top - gap - menu.height, minTop, maxTop) };
}

export const isOutside = (anchor: Box, area: Box) => anchor.top + anchor.height <= area.top || anchor.top >= area.top + area.height;
