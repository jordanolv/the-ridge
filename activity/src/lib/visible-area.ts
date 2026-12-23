import type { Box } from './menu-placement';

export function visibleArea(): Box {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:0;top:calc(env(safe-area-inset-top, 0px) + var(--discord-overlay, 0px));bottom:env(safe-area-inset-bottom, 0px)';
  document.body.append(probe);
  const { top, bottom } = probe.getBoundingClientRect();
  probe.remove();
  return { left: 0, top, width: window.innerWidth, height: bottom - top };
}
