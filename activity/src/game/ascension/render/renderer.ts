import type { ClimberLook } from '../../../../../src/features/ascension/characters';
import type { ClimbEvent, Climber } from '../../../../../src/features/ascension/game/climber';
import { REACH } from '../../../../../src/features/ascension/game/constants';
import { firstHoldAbove, zoneAt, type Level } from '../../../../../src/features/ascension/game/level';
import { makeView, sx, sy, type View } from './camera';
import { drawClimberBack, type Pose } from './climber-sprite';
import { css } from './color';
import { ambienceAt } from './palette';
import { Scenery } from './scenery';
import { WallRenderer } from './wall';
import { Weather } from './weather';

export interface Frame {
  climber: Climber;
  time: number;
  gust: number;
  warning: number;
  showReach: boolean;
}

const HARNESS = 31;
const CLIMBER_SIZE = 1.4;

export function relayAnchor(level: Level, ledgeId: number): { x: number; y: number } {
  const ledge = level.ledges[ledgeId];
  if (ledge.relay === 0) return { x: 60, y: -60 };
  return { x: Math.min(ledge.x2 - 10, ledge.x1 + 16), y: ledge.y + 30 };
}

export function reachableHolds(level: Level, climber: Climber): Set<number> {
  const set = new Set<number>();
  if (climber.mode !== 'hang' && climber.mode !== 'stand') return set;
  const r2 = REACH.radius * REACH.radius;
  const { holds } = level;
  for (let i = firstHoldAbove(holds, climber.y - REACH.radius); i < holds.length && holds[i].y <= climber.y + REACH.radius; i++) {
    const hold = holds[i];
    const dx = hold.x - climber.x;
    const dy = hold.y - climber.y;
    if (hold.id !== climber.hold && dx * dx + dy * dy <= r2) set.add(hold.id);
  }
  return set;
}

export class AscensionRenderer {
  private readonly scenery: Scenery;
  private readonly wall: WallRenderer;
  readonly weather: Weather;
  private camY: number | null = null;
  private lastX = 0;
  private walking = 0;
  private width = 1;
  private height = 1;
  avatar: CanvasImageSource | null = null;

  constructor(private readonly level: Level, private readonly look: ClimberLook | null, private readonly ctx: CanvasRenderingContext2D) {
    this.scenery = new Scenery(level.seed);
    this.wall = new WallRenderer(level, ctx);
    this.weather = new Weather(level);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  react(events: readonly ClimbEvent[], climber: Climber): void {
    const zone = zoneAt(this.level, climber.y).id;
    for (const event of events) {
      if (event === 'grab' || event === 'mantle') this.weather.burst(zone === 'ice' || zone === 'summit' ? 'snow' : 'chalk', climber.x, climber.y);
      else if (event === 'land') this.weather.burst(zone === 'ice' || zone === 'summit' ? 'snow' : 'pebbles', climber.x, climber.y - REACH.standingHands);
      else if (event === 'whipper' || event === 'exhausted') this.weather.burst('pebbles', climber.x, climber.y);
    }
  }

  private follow(climber: Climber, dt: number): number {
    const minCam = (this.height * 0.38) / makeView(this.width, this.height, 0).scale - 70;
    const lead = climber.mode === 'caught' ? 0 : 36;
    const target = Math.max(minCam, Math.min(this.level.height + 40, climber.y + lead));
    if (this.camY === null) this.camY = target;
    this.camY += (target - this.camY) * Math.min(1, dt * (climber.mode === 'caught' ? 2 : 3.5));
    return this.camY;
  }

  render(frame: Frame, dt: number): View {
    const { ctx, level } = this;
    const { climber } = frame;
    const camY = this.follow(climber, dt);
    const view = makeView(this.width, this.height, camY);
    const progress = Math.max(0, Math.min(1, camY / level.height));
    const ambience = ambienceAt(level.zones, camY);
    const windy = climber.y >= level.windFrom;

    this.weather.update(dt, windy ? frame.gust * 0.9 + (progress > 0.5 ? 0.08 : 0) : 0);
    this.scenery.draw(ctx, this.width, this.height, ambience, progress, camY, frame.time);
    this.wall.draw(ctx, view, {
      reachable: frame.showReach ? reachableHolds(level, climber) : new Set(),
      checkpoint: climber.checkpoint,
      time: frame.time,
      wind: frame.gust,
      flagAvatar: this.avatar,
    });
    if (this.look) {
      this.rope(view, climber, frame.time, this.look);
      this.climber(view, climber, frame, dt, this.look);
    }
    this.weather.drawWorld(ctx, view, this.width);
    const fog = this.weather.fogAt(camY);
    this.weather.drawScreen(ctx, this.width, this.height, ambience.snow, windy ? frame.gust : 0, fog);
    this.vignette(ambience.skyTop);
    return view;
  }

  private rope(view: View, climber: Climber, time: number, look: ClimberLook): void {
    const { ctx } = this;
    const anchor = relayAnchor(this.level, climber.checkpoint);
    const hx = sx(view, climber.x + 3);
    const hy = sy(view, climber.y - HARNESS * CLIMBER_SIZE);
    const ax = sx(view, anchor.x);
    const ay = sy(view, anchor.y);
    const sag = Math.min(80, Math.abs(ay - hy) * 0.12 + 10) + Math.sin(time * 2) * 2;
    ctx.strokeStyle = look.rope;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(1.2, 1.4 * view.scale);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo((hx + ax) / 2 + sag * 0.6, (hy + ay) / 2 + sag, ax, ay);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private pose(climber: Climber, frame: Frame, dt: number): Pose {
    const zone = zoneAt(this.level, climber.y).id;
    const tools = zone === 'ice' || zone === 'summit';
    const base = { time: frame.time, facing: climber.facing, tools, wind: frame.gust, tired: 1 - climber.stamina / 100 };
    const moved = Math.abs(climber.x - this.lastX) > 0.01;
    this.lastX = climber.x;
    this.walking = moved ? 0.15 : Math.max(0, this.walking - dt);
    switch (climber.mode) {
      case 'move': {
        const move = climber.move!;
        return { ...base, kind: 'reach', reach: { dx: Math.sign(move.target.x - move.fromX), dy: Math.sign(move.target.y - move.fromY), progress: move.step / move.steps } };
      }
      case 'stand':
        return { ...base, kind: this.walking > 0 ? 'walk' : 'stand' };
      case 'air':
        return { ...base, kind: 'air', vx: climber.vx };
      case 'caught':
        return { ...base, kind: 'caught' };
      case 'summit':
        return { ...base, kind: 'summit' };
      default:
        return { ...base, kind: 'hang' };
    }
  }

  private climber(view: View, climber: Climber, frame: Frame, dt: number, look: ClimberLook): void {
    const { ctx } = this;
    const pose = this.pose(climber, frame, dt);
    const x = sx(view, climber.x);
    let y = sy(view, climber.y);
    if (climber.mode === 'caught') y += Math.sin(Math.min(1, climber.caughtStep / 20) * Math.PI) * 10 * view.scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(view.scale * CLIMBER_SIZE, view.scale * CLIMBER_SIZE);
    ctx.fillStyle = 'rgba(0,0,10,0.25)';
    ctx.beginPath();
    ctx.ellipse(3, 26, 9, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawClimberBack(ctx, look, pose);
    ctx.restore();
  }

  private vignette(color: readonly [number, number, number]): void {
    const { ctx, width, height } = this;
    const g = ctx.createRadialGradient(width / 2, height * 0.55, Math.min(width, height) * 0.35, width / 2, height * 0.55, Math.max(width, height) * 0.8);
    g.addColorStop(0, css(color, 0));
    g.addColorStop(1, css(color, 0.55));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}
