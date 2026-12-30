import { drawReplay, WORLD_HEIGHT, WORLD_WIDTH } from '../replay-draw';
import type { ReplayRenderer, StageInput } from './renderer';

export function createCanvasRenderer({ container, prepared, players }: StageInput): ReplayRenderer {
  const canvas = document.createElement('canvas');
  canvas.className = 'block w-full';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let scale = 1;
  let width = 0;
  const resize = () => {
    if (container.clientWidth === width) return;
    width = container.clientWidth;
    const ratio = window.devicePixelRatio || 1;
    scale = (width / WORLD_WIDTH) * ratio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round((width * WORLD_HEIGHT * ratio) / WORLD_WIDTH);
    canvas.style.height = `${(width * WORLD_HEIGHT) / WORLD_WIDTH}px`;
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  return {
    render(t) {
      if (ctx) drawReplay({ ctx, scale, prepared, players }, t);
    },
    dispose() {
      observer.disconnect();
      canvas.remove();
    },
  };
}
