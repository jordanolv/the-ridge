import * as Phaser from 'phaser';
import { PLAYER_SIZE, STAMINA, STEP_SECONDS } from '../../../../src/features/ascension/game/constants';
import { avalancheSlab } from '../../../../src/features/ascension/game/hazards';
import { zoneAt, type Block, type Level, type ZoneKind } from '../../../../src/features/ascension/game/level';
import { createRng } from '../../../../src/features/ascension/game/rng';
import { InputRecorder } from '../../../../src/features/ascension/game/input-log';
import { stepsToMs } from '../../../../src/features/ascension/game/run-time';
import { altitudeMeters, createWorld, stepWorld, type World } from '../../../../src/features/ascension/game/world';
import type { Controls } from './controls';
import { createTextures, TEXTURES } from './textures';

export type HazardAlert = { kind: 'avalanche' } | { kind: 'gust'; dir: -1 | 1 } | null;

export interface SceneHud {
  timeMs: number;
  altitude: number;
  summitAltitude: number;
  stamina: number;
  exhausted: boolean;
  zone: string;
  alert: HazardAlert;
}

export interface FinishedRun {
  inputs: string;
  timeMs: number;
}

export interface SceneSetup {
  level: Level;
  controls: Controls;
  avatar: HTMLCanvasElement;
  name: string;
  onFrame: (hud: SceneHud) => void;
  onSummit: (run: FinishedRun) => void;
  onReady: () => void;
}

const SNOWY: ZoneKind[] = ['ridge', 'couloir', 'summit'];

const FACE_TINTS: Record<ZoneKind, number> = {
  foothills: 0xb8c4b0,
  cliff: 0xd6d3e8,
  ridge: 0xc7d2fe,
  couloir: 0xe0e7ff,
  summit: 0xf1f5ff,
};
const MAX_FRAME_SECONDS = 0.25;
const SKY_ABOVE_SUMMIT = 220;

const color = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;

const randomZone = (w: number, h: number) => ({ type: 'random', source: new Phaser.Geom.Rectangle(0, 0, w, h) as Phaser.Types.GameObjects.Particles.RandomZoneSource });

export class AscensionScene extends Phaser.Scene {
  private world!: World;
  private readonly recorder = new InputRecorder();
  private running = false;
  private accumulator = 0;
  private summitReported = false;
  private previous = { x: 0, y: 0 };
  private cameraY = 0;
  private viewW = 0;
  private viewH = 0;
  private windDir = 0;

  private sky!: Phaser.GameObjects.Graphics;
  private ridgeFar!: Phaser.GameObjects.Image;
  private ridgeNear!: Phaser.GameObjects.Image;
  private fx!: Phaser.GameObjects.Graphics;
  private climber!: Phaser.GameObjects.Container;
  private climberSprite!: Phaser.GameObjects.Image;
  private nameTag!: Phaser.GameObjects.Text;
  private rocks = new Map<number, Phaser.GameObjects.Image>();
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private snow!: Phaser.GameObjects.Particles.ParticleEmitter;
  private wind!: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private readonly setup: SceneSetup) {
    super('ascension');
  }

  create(): void {
    const { level } = this.setup;
    createTextures(this, this.setup.avatar);

    this.sky = this.add.graphics().setScrollFactor(0).setDepth(-100);
    this.ridgeFar = this.add.image(0, 0, TEXTURES.ridgeFar).setScrollFactor(0).setOrigin(0.5, 1).setDepth(-90);
    this.ridgeNear = this.add.image(0, 0, TEXTURES.ridgeNear).setScrollFactor(0).setOrigin(0.5, 1).setDepth(-80);

    for (const zone of level.zones) {
      this.add.tileSprite(0, zone.top, level.width, zone.bottom - zone.top, TEXTURES.rockFace).setOrigin(0).setTint(FACE_TINTS[zone.kind]).setDepth(-50);
    }
    const edges = this.add.graphics().setDepth(-49);
    edges.fillGradientStyle(0x070814, 0x070814, 0x070814, 0x070814, 0.75, 0, 0.75, 0);
    edges.fillRect(0, 0, 36, level.height);
    edges.fillGradientStyle(0x070814, 0x070814, 0x070814, 0x070814, 0, 0.75, 0, 0.75);
    edges.fillRect(level.width - 36, 0, 36, level.height);

    this.drawCourse(level);
    this.add.image(level.summit.x + level.summit.w / 2 - 4, level.summit.y, TEXTURES.flag).setOrigin(0, 1).setDepth(5);

    this.fx = this.add.graphics().setDepth(20);
    this.climberSprite = this.add.image(0, 0, TEXTURES.climber).setOrigin(0.5, 1);
    const head = this.add.image(0, -PLAYER_SIZE.h + 7, TEXTURES.avatar).setDisplaySize(15, 15);
    this.climber = this.add.container(0, 0, [this.climberSprite, head]).setDepth(10);
    this.nameTag = this.add
      .text(0, 0, this.setup.name, { fontFamily: 'Inter Variable, sans-serif', fontSize: '10px', fontStyle: 'bold', color: '#ffffff', stroke: '#070814', strokeThickness: 3 })
      .setOrigin(0.5, 1)
      .setDepth(11);

    this.dust = this.add.particles(0, 0, TEXTURES.dot, { speed: { min: 30, max: 120 }, scale: { start: 0.6, end: 0 }, lifespan: 500, tint: 0xa8a29e, emitting: false }).setDepth(15);
    this.snow = this.add
      .particles(0, 0, TEXTURES.dot, { speedY: { min: 30, max: 70 }, speedX: { min: -15, max: 15 }, scale: { min: 0.2, max: 0.45 }, alpha: { start: 0.8, end: 0.2 }, lifespan: 15000, frequency: 120, emitting: false })
      .setScrollFactor(0)
      .setDepth(30);
    this.wind = this.add
      .particles(0, 0, TEXTURES.streak, { lifespan: 1100, speedX: { min: 500, max: 800 }, alpha: { start: 0.6, end: 0 }, frequency: 40, emitting: false })
      .setScrollFactor(0)
      .setDepth(30);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this));
    this.layout();
    this.reset();
    this.setup.onReady();
  }

  reset(): void {
    this.world = createWorld(this.setup.level);
    this.recorder.clear();
    this.accumulator = 0;
    this.summitReported = false;
    this.previous = { x: this.world.player.x, y: this.world.player.y };
    this.rocks.forEach(rock => rock.destroy());
    this.rocks.clear();
    this.cameraY = this.cameraTarget();
  }

  setRunning(running: boolean): void {
    this.running = running;
  }

  update(_time: number, deltaMs: number): void {
    const seconds = Math.min(deltaMs / 1000, MAX_FRAME_SECONDS);
    if (this.running) this.simulate(seconds);
    this.render(seconds);
    this.setup.onFrame(this.hud());
  }

  private simulate(seconds: number): void {
    const { player } = this.world;
    this.accumulator += seconds;
    const input = this.setup.controls.read();
    while (this.accumulator >= STEP_SECONDS && !this.world.reachedSummit) {
      this.previous = { x: player.x, y: player.y };
      this.recorder.record(input);
      stepWorld(this.world, input);
      this.accumulator -= STEP_SECONDS;
    }
    this.playEvents();
    if (this.world.reachedSummit && !this.summitReported) {
      this.summitReported = true;
      this.dust.explode(30, player.x + PLAYER_SIZE.w / 2, player.y + PLAYER_SIZE.h);
      this.setup.onSummit({ inputs: this.recorder.encode(), timeMs: stepsToMs(this.world.steps) });
    }
  }

  private playEvents(): void {
    for (const event of this.world.events) {
      if (event.kind === 'rock-shatter') this.dust.explode(8, event.x, event.y);
      if (event.kind === 'rock-hit') {
        this.dust.explode(12, event.x, event.y);
        this.cameras.main.shake(140, 0.006);
      }
      if (event.kind === 'avalanche-hit') this.cameras.main.shake(300, 0.012);
    }
    this.world.events.length = 0;
  }

  private hud(): SceneHud {
    const { level, player, hazards } = this.world;
    const zone = zoneAt(level, player.y);
    const alert: HazardAlert =
      zone.kind === 'couloir' && hazards.avalanche.phase === 'warning'
        ? { kind: 'avalanche' }
        : zone.kind === 'ridge' && hazards.wind.phase !== 'calm'
          ? { kind: 'gust', dir: hazards.wind.dir }
          : null;
    return {
      timeMs: stepsToMs(this.world.steps),
      altitude: altitudeMeters(level, player.y),
      summitAltitude: altitudeMeters(level, level.summit.y - PLAYER_SIZE.h),
      stamina: player.stamina.value / STAMINA.max,
      exhausted: player.stamina.exhausted,
      zone: zone.label,
      alert,
    };
  }

  private layout(): void {
    const { width, height } = this.scale.gameSize;
    const camera = this.cameras.main;
    camera.setZoom(Math.min(height / 470, width / 330));
    this.viewW = width / camera.zoom;
    this.viewH = height / camera.zoom;

    const span = Math.max(this.viewW * 1.3, 1024);
    this.ridgeFar.setDisplaySize(span, span * 0.3);
    this.ridgeNear.setDisplaySize(span, span * 0.3);
    this.snow.setPosition(width / 2 - this.viewW / 2, height / 2 - this.viewH / 2 - 10);
    this.snow.clearEmitZones().addEmitZone(randomZone(this.viewW, 1));
    this.wind.clearEmitZones().addEmitZone(randomZone(1, this.viewH));
    this.windDir = 0;
    this.nameTag.setResolution(Math.min(4, camera.zoom * window.devicePixelRatio));
  }

  private cameraTarget(): number {
    const { player, level } = this.world;
    const target = player.y + PLAYER_SIZE.h / 2 - this.viewH * 0.08;
    return Math.max(this.viewH / 2 - SKY_ABOVE_SUMMIT, Math.min(level.height - this.viewH / 2, target));
  }

  private render(seconds: number): void {
    const { player, level } = this.world;
    const alpha = this.running ? this.accumulator / STEP_SECONDS : 1;
    const x = Phaser.Math.Linear(this.previous.x, player.x, alpha);
    const y = Phaser.Math.Linear(this.previous.y, player.y, alpha);
    const camera = this.cameras.main;

    this.cameraY += (this.cameraTarget() - this.cameraY) * (1 - Math.exp(-seconds * 8));
    const centerX = this.viewW >= level.width + 40 ? level.width / 2 : Phaser.Math.Clamp(x + PLAYER_SIZE.w / 2, this.viewW / 2 - 40, level.width + 40 - this.viewW / 2);
    camera.centerOn(centerX, this.cameraY);

    const progress = Phaser.Math.Clamp((level.spawn.y - player.y) / (level.spawn.y - level.summit.y), 0, 1);
    this.drawSky(progress);
    this.drawClimber(x, y);
    this.drawRocks();
    this.drawFx(x, y);
    this.updateWeather();
  }

  private drawSky(progress: number): void {
    const { width, height } = this.scale.gameSize;
    const top = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x070814),
      Phaser.Display.Color.ValueToColor(0x2e1f5e),
      100,
      progress * 100,
    );
    const bottom = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x141936),
      Phaser.Display.Color.ValueToColor(0xb4568a),
      100,
      progress * 100,
    );
    const left = width / 2 - this.viewW / 2;
    const upper = height / 2 - this.viewH / 2;
    this.sky.clear();
    this.sky.fillGradientStyle(
      Phaser.Display.Color.GetColor(top.r, top.g, top.b),
      Phaser.Display.Color.GetColor(top.r, top.g, top.b),
      Phaser.Display.Color.GetColor(bottom.r, bottom.g, bottom.b),
      Phaser.Display.Color.GetColor(bottom.r, bottom.g, bottom.b),
      1,
    );
    this.sky.fillRect(left, upper, this.viewW, this.viewH);
    const base = height / 2 + this.viewH / 2;
    this.ridgeFar.setPosition(width / 2, base + progress * 140);
    this.ridgeNear.setPosition(width / 2, base + 40 + progress * 260);
  }

  private drawClimber(x: number, y: number): void {
    const { player } = this.world;
    const texture = player.mode === 'cling' ? TEXTURES.climberGrip : player.mode === 'air' ? TEXTURES.climberAir : TEXTURES.climber;
    const walking = player.mode === 'ground' && Math.abs(player.vx) > 20;
    const bob = walking ? Math.round(Math.sin(this.time.now / 60)) : 0;
    this.climberSprite.setTexture(texture).setFlipX(player.facing === -1);
    this.climber.setPosition(x + PLAYER_SIZE.w / 2, y + PLAYER_SIZE.h + bob);
    this.climber.setAlpha(player.stun > 0 && Math.floor(this.time.now / 80) % 2 === 0 ? 0.35 : 1);
    this.nameTag.setPosition(x + PLAYER_SIZE.w / 2, y - 3);
  }

  private drawRocks(): void {
    const alive = new Set<number>();
    for (const rock of this.world.hazards.rocks) {
      alive.add(rock.id);
      let sprite = this.rocks.get(rock.id);
      if (!sprite) {
        sprite = this.add.image(rock.x, rock.y, TEXTURES.rock).setDepth(12);
        this.rocks.set(rock.id, sprite);
      }
      sprite.setDisplaySize(rock.r * 2.4, rock.r * 2.4);
      if (rock.warning > 0) {
        sprite.setPosition(rock.x + Math.sin(this.time.now / 25) * 1.5, rock.y).setAlpha(0.55 + 0.45 * Math.sin(this.time.now / 60)).setTint(0xfca5a5);
      } else {
        sprite.setPosition(rock.x, rock.y).setAlpha(1).clearTint().setRotation(sprite.rotation + 0.15);
      }
    }
    for (const [id, sprite] of this.rocks) {
      if (alive.has(id)) continue;
      sprite.destroy();
      this.rocks.delete(id);
    }
  }

  private drawFx(x: number, y: number): void {
    const { player, hazards, level } = this.world;
    this.fx.clear();

    const couloir = level.zones.find(zone => zone.kind === 'couloir')!;
    if (hazards.avalanche.phase === 'warning') {
      const lane = level.avalancheLanes[hazards.avalanche.lane];
      this.fx.fillStyle(0xef4444, 0.12 + 0.12 * Math.sin(this.time.now / 90));
      this.fx.fillRect(lane.x, couloir.top, lane.w, couloir.bottom - couloir.top);
    }
    const slab = avalancheSlab(hazards, level);
    if (slab) {
      this.fx.fillStyle(0xe8eefc, 0.95);
      this.fx.fillRect(slab.x, slab.y, slab.w, slab.h);
      this.fx.fillStyle(0xffffff, 0.6);
      this.fx.fillRect(slab.x, slab.y - 160, slab.w, 160);
      if (Math.random() < 0.5) this.dust.explode(2, slab.x + Math.random() * slab.w, slab.y + slab.h);
    }

    const stamina = player.stamina.value / STAMINA.max;
    if (stamina < 1) {
      const barX = x + PLAYER_SIZE.w / 2 - 12;
      const barY = y - 18;
      this.fx.fillStyle(0x070814, 0.7);
      this.fx.fillRect(barX - 1, barY - 1, 26, 5);
      this.fx.fillStyle(player.stamina.exhausted ? 0xef4444 : stamina < 0.3 ? 0xf59e0b : 0x67e8f9, 1);
      this.fx.fillRect(barX, barY, 24 * stamina, 3);
    }
  }

  private updateWeather(): void {
    const { player, level, hazards } = this.world;
    const zone = zoneAt(level, player.y).kind;
    this.snow.emitting = SNOWY.includes(zone);
    this.snow.frequency = zone === 'couloir' ? 60 : 140;

    const gusting = zone === 'ridge' && hazards.wind.phase === 'gust';
    this.wind.emitting = gusting;
    if (gusting && hazards.wind.dir !== this.windDir) {
      const { width, height } = this.scale.gameSize;
      const dir = hazards.wind.dir;
      const left = width / 2 - this.viewW / 2;
      this.windDir = dir;
      this.wind.setPosition(dir === 1 ? left - 40 : left + this.viewW + 40, height / 2 - this.viewH / 2);
      this.wind.updateConfig({ speedX: { min: dir * 500, max: dir * 800 } });
    }
  }

  private drawCourse(level: Level): void {
    const terrain = this.add.graphics().setDepth(0);
    const rng = createRng(level.seed);

    const couloir = level.zones.find(zone => zone.kind === 'couloir')!;
    for (const lane of level.avalancheLanes) {
      terrain.fillStyle(0xdbeafe, 0.06);
      terrain.fillRect(lane.x, couloir.top, lane.w, couloir.bottom - couloir.top);
    }

    for (const block of level.blocks) this.drawBlock(terrain, block, SNOWY.includes(zoneAt(level, block.y).kind), rng);

    for (const zone of level.zones.slice(1)) {
      this.add
        .text(10, zone.bottom - 6, `${zone.label.toUpperCase()} · ${altitudeMeters(level, zone.bottom)} m`, { fontFamily: 'Inter Variable, sans-serif', fontSize: '11px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0, 1)
        .setAlpha(0.3)
        .setDepth(1);
    }
  }

  private drawBlock(g: Phaser.GameObjects.Graphics, block: Block, snowy: boolean, rng: () => number): void {
    const { x, y, w, h } = block;
    const ground = block.kind === 'ground';
    g.fillStyle(color(ground ? '#2b3049' : '#6b7389'), 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(color('#3a4058'), 1);
    g.fillRect(x, y + h - 4, w, 4);
    g.lineStyle(1, 0x0b0d1c, 0.8);
    g.strokeRect(x, y, w, h);

    if (block.kind === 'pillar') {
      g.fillStyle(color('#575e76'), 1);
      for (let i = 9; i < w - 5; i += 13) g.fillRect(x + i, y + 8, 2, h - 12);
      g.fillStyle(color('#c7cede'), 1);
      for (let j = y + 18; j < y + h - 8; j += 24) {
        g.fillRect(x - 2, j, 4, 3);
        g.fillRect(x + w - 2, j + 12, 4, 3);
      }
    }

    if (snowy || block.kind === 'summit') {
      g.fillStyle(color('#f1f5ff'), 1);
      g.fillRect(x - 1, y - 2, w + 2, 5);
      for (let i = 0; i < w / 18; i++) g.fillCircle(x + 4 + rng() * (w - 8), y - 1, 2 + rng() * 2);
    } else {
      g.fillStyle(color(ground ? '#4d6b45' : '#a9b2c7'), 1);
      g.fillRect(x, y, w, 3);
    }
  }
}
