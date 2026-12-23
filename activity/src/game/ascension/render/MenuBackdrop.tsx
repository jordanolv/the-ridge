import { useEffect, useRef } from 'react';
import { createClimber } from '../../../../../src/features/ascension/game/climber';
import type { Level } from '../../../../../src/features/ascension/game/level';
import { AscensionRenderer } from './renderer';

const PAN_SECONDS = 70;
const MAX_PIXEL_RATIO = 1.5;

/** Le décor des menus : la caméra remonte lentement la voie, du pied au sommet, en boucle. */
export function MenuBackdrop({ level }: { level: Level }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const renderer = new AscensionRenderer(level, null, ctx);
    const climber = createClimber(level);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      renderer.resize(rect.width, rect.height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let frame = 0;
    let last = performance.now();
    const start = last;
    const draw = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = ((now - start) / 1000 / PAN_SECONDS) % 1;
      const eased = t < 0.08 ? 0 : (1 - Math.cos(((t - 0.08) / 0.92) * Math.PI)) / 2;
      const camera = { ...climber, y: climber.y + eased * level.height };
      renderer.render({ climber: camera, time: now / 1000, gust: 0, warning: 0, showReach: false }, dt);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [level]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />;
}
