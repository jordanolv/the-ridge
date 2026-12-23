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

export function placeBeside(anchor: Box, menu: Size, viewport: Size, gap = 8, margin = 8): MenuPlacement {
  const right = anchor.left + anchor.width;
  const bottom = anchor.top + anchor.height;
  const maxLeft = viewport.width - margin - menu.width;
  const maxTop = viewport.height - margin - menu.height;
  const besideTop = clamp(anchor.top, margin, maxTop);
  const stackedLeft = clamp(anchor.left, margin, maxLeft);

  if (right + gap <= maxLeft) return { side: 'right', left: right + gap, top: besideTop };
  if (anchor.left - gap - menu.width >= margin) return { side: 'left', left: anchor.left - gap - menu.width, top: besideTop };
  if (bottom + gap <= maxTop) return { side: 'bottom', left: stackedLeft, top: bottom + gap };
  if (anchor.top - gap - menu.height >= margin) return { side: 'top', left: stackedLeft, top: anchor.top - gap - menu.height };

  const roomBelow = viewport.height - bottom;
  return roomBelow >= anchor.top
    ? { side: 'bottom', left: stackedLeft, top: clamp(bottom + gap, margin, maxTop) }
    : { side: 'top', left: stackedLeft, top: clamp(anchor.top - gap - menu.height, margin, maxTop) };
}
