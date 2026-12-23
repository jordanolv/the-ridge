import { useEffect, useRef } from 'react';
import type { ClimberLook } from '../../../../../src/features/ascension/characters';
import { drawClimberFront } from './climber-sprite';

/** Le grimpeur en attente, animé : respiration, regard, magnésie. */
export function ClimberPreview({ look, size = 120, className = '' }: { look: ClimberLook; size?: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * ratio;
    canvas.height = size * ratio;
    let frame = 0;
    const offset = Math.random() * 10;
    const draw = (now: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const scale = size / 58;
      ctx.translate(size / 2, size * 0.12);
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 48, 12, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      drawClimberFront(ctx, look, now / 1000 + offset);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [look, size]);

  return <canvas ref={canvasRef} className={className} style={{ width: size, height: size }} aria-hidden />;
}
