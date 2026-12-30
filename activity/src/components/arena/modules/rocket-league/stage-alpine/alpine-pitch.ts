import * as THREE from 'three';
import { merge } from './geometry';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants';
import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { QualityPreset } from './quality';

export const ALPINE_TEAM_COLORS: Record<KickoffSide, string> = { a: '#2f7df6', b: '#f2762e' };
const LINE_COLOR = 'rgba(24, 47, 82, 0.82)';
const TEXTURE_SCALE = 8;
const BOARD_HEIGHT = 1.5;
const WOOD = 0x7a4a2c;
const TIMBER = 0x8a5a32;
const SNOW = 0xf2f6fb;

export interface Pitch {
  group: THREE.Group;
  update(t: number, pulse: GoalPulse | null): void;
  dispose(): void;
}

export interface GoalPulse {
  scorer: KickoffSide;
  intensity: number;
}

type Point = [number, number];

const defender = (scorer: KickoffSide): KickoffSide => (scorer === 'a' ? 'b' : 'a');

export function pitchOutline(): Point[] {
  const { halfLength: l, halfWidth: w, corner: c } = ARENA;
  return [
    [-l + c, -w],
    [l - c, -w],
    [l, -w + c],
    [l, w - c],
    [l - c, w],
    [-l + c, w],
    [-l, w - c],
    [-l, -w + c],
  ];
}

function pitchTexture(anisotropy: number): THREE.CanvasTexture {
  const length = ARENA.halfLength + ARENA.goalDepth;
  const width = length * 2 * TEXTURE_SCALE;
  const height = ARENA.halfWidth * 2 * TEXTURE_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const toX = (x: number) => (x + length) * TEXTURE_SCALE;
  const toY = (y: number) => (y + ARENA.halfWidth) * TEXTURE_SCALE;
  const path = (points: Point[]) => {
    ctx.beginPath();
    points.forEach(([x, y], index) => (index ? ctx.lineTo(toX(x), toY(y)) : ctx.moveTo(toX(x), toY(y))));
    ctx.closePath();
  };

  ctx.fillStyle = '#dbe4ef';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  path(pitchOutline());
  ctx.clip();
  ctx.fillStyle = '#f4f8fc';
  ctx.fillRect(0, 0, width, height);
  const bands = 12;
  for (let i = 0; i < bands; i++) {
    if (i % 2) continue;
    ctx.fillStyle = 'rgba(203, 219, 238, 0.35)';
    ctx.fillRect(toX(-ARENA.halfLength + (i * ARENA.halfLength * 2) / bands), 0, (ARENA.halfLength * 2 * TEXTURE_SCALE) / bands, height);
  }
  ctx.strokeStyle = 'rgba(176, 196, 222, 0.45)';
  ctx.lineWidth = 1;
  for (let row = 0; row < height; row += 3) {
    ctx.beginPath();
    ctx.moveTo(0, row + 0.5);
    ctx.lineTo(width, row + 0.5);
    ctx.stroke();
  }
  for (const [side, from, to] of [['a', -ARENA.halfLength, 0], ['b', 0, ARENA.halfLength]] as const) {
    const gradient = ctx.createLinearGradient(toX(from), 0, toX(to), 0);
    gradient.addColorStop(side === 'a' ? 0 : 1, `${ALPINE_TEAM_COLORS[side]}40`);
    gradient.addColorStop(side === 'a' ? 1 : 0, `${ALPINE_TEAM_COLORS[side]}00`);
    ctx.fillStyle = gradient;
    ctx.fillRect(toX(from), 0, (to - from) * TEXTURE_SCALE, height);
  }
  ctx.restore();

  ctx.strokeStyle = LINE_COLOR;
  ctx.lineWidth = 0.4 * TEXTURE_SCALE;
  path(pitchOutline());
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(-ARENA.halfWidth));
  ctx.lineTo(toX(0), toY(ARENA.halfWidth));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(toX(0), toY(0), 10 * TEXTURE_SCALE, 0, Math.PI * 2);
  ctx.stroke();
  for (const direction of [-1, 1]) {
    const goalLine = direction * ARENA.halfLength;
    ctx.strokeRect(Math.min(toX(goalLine), toX(goalLine - direction * 11)), toY(-15), 11 * TEXTURE_SCALE, 30 * TEXTURE_SCALE);
    ctx.save();
    ctx.strokeStyle = direction < 0 ? ALPINE_TEAM_COLORS.a : ALPINE_TEAM_COLORS.b;
    ctx.lineWidth = 0.6 * TEXTURE_SCALE;
    ctx.beginPath();
    ctx.moveTo(toX(goalLine), toY(-ARENA.goalHalfWidth));
    ctx.lineTo(toX(goalLine), toY(ARENA.goalHalfWidth));
    ctx.stroke();
    ctx.restore();
  }

  const ridge: Point[] = [[-7.5, 2.5], [-4.5, -2], [-2.5, 0], [0.5, -5], [3, -1], [4.5, -2.5], [7.5, 2.5]];
  ctx.fillStyle = 'rgba(24, 47, 82, 0.16)';
  path(ridge);
  ctx.fill();
  ctx.beginPath();
  ridge.forEach(([x, y], index) => (index ? ctx.lineTo(toX(x), toY(y)) : ctx.moveTo(toX(x), toY(y))));
  ctx.lineWidth = 0.35 * TEXTURE_SCALE;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = LINE_COLOR;
  ctx.font = `bold ${2.4 * TEXTURE_SCALE}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('THE RIDGE', toX(0), toY(6.2));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

function boardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#16304f';
  ctx.fillRect(0, 0, 512, 32);
  ctx.fillStyle = '#e8f1fb';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE RIDGE', 18, 17);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('▲ ARÈNE ALPINE', 200, 17);
  ctx.fillStyle = '#e8f1fb';
  ctx.fillText('▲', 440, 17);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

function segments(): [Point, Point][] {
  const outline = pitchOutline();
  const edges: [Point, Point][] = [];
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length];
    const endWall = from[0] === to[0] && Math.abs(from[0]) === ARENA.halfLength;
    if (!endWall) {
      edges.push([from, to]);
      return;
    }
    const x = from[0];
    const sign = Math.sign(to[1] - from[1]);
    edges.push([from, [x, -sign * ARENA.goalHalfWidth]], [[x, sign * ARENA.goalHalfWidth], to]);
  });
  return edges;
}

function boxAlong([from, to]: [Point, Point], height: number, thickness: number, lift: number, outward: number): THREE.BufferGeometry {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  const geometry = new THREE.BoxGeometry(length + thickness, height, thickness);
  const normal = new THREE.Vector2(dy, -dx).normalize();
  const mid = new THREE.Vector2((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  if (mid.dot(normal) < 0) normal.negate();
  geometry.rotateY(-Math.atan2(dy, dx));
  geometry.translate(mid.x + normal.x * outward, lift + height / 2, mid.y + normal.y * outward);
  return geometry;
}

function wallFrame(): THREE.BufferGeometry {
  const outline = pitchOutline();
  const vertices: number[] = [];
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length];
    vertices.push(from[0], ARENA.ceiling, from[1], to[0], ARENA.ceiling, to[1]);
    vertices.push(from[0], BOARD_HEIGHT, from[1], from[0], ARENA.ceiling, from[1]);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function glassWalls(): THREE.BufferGeometry {
  const parts = segments().map(edge => boxAlong(edge, ARENA.ceiling - BOARD_HEIGHT, 0.05, BOARD_HEIGHT, 0.3));
  for (const direction of [-1, 1]) {
    const x = direction * ARENA.halfLength;
    parts.push(boxAlong([[x, -ARENA.goalHalfWidth], [x, ARENA.goalHalfWidth]], ARENA.ceiling - ARENA.goalHeight, 0.05, ARENA.goalHeight, 0.3));
  }
  return merge(parts);
}

function netGeometry(direction: number): THREE.BufferGeometry {
  const front = direction * ARENA.halfLength;
  const back = direction * (ARENA.halfLength + ARENA.goalDepth);
  const w = ARENA.goalHalfWidth;
  const h = ARENA.goalHeight;
  const vertices: number[] = [];
  const line = (a: number[], b: number[]) => vertices.push(...a, ...b);
  for (let y = 0; y <= h; y += 1) line([back, y, -w], [back, y, w]);
  for (let z = -w; z <= w; z += 1) {
    line([back, 0, z], [back, h, z]);
    line([front, h, z], [back, h, z]);
  }
  for (const z of [-w, w]) {
    for (let y = 0; y <= h; y += 1) line([front, y, z], [back, y, z]);
    for (let step = 0; step <= ARENA.goalDepth; step += 1) line([front + direction * step, 0, z], [front + direction * step, h, z]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function goalFrame(direction: number): THREE.BufferGeometry {
  const front = direction * ARENA.halfLength;
  const back = direction * (ARENA.halfLength + ARENA.goalDepth);
  const w = ARENA.goalHalfWidth;
  const h = ARENA.goalHeight;
  const beam = 0.55;
  const parts: THREE.BufferGeometry[] = [];
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  for (const z of [-w, w]) {
    box(beam, h, beam, front, h / 2, z);
    box(beam, h, beam, back, h / 2, z);
    box(ARENA.goalDepth, beam, beam, (front + back) / 2, h, z);
  }
  box(beam, beam, w * 2 + beam, front, h, 0);
  box(beam, beam, w * 2 + beam, back, h, 0);
  return merge(parts);
}

export function buildPitch(preset: QualityPreset, anisotropy: number, receiveShadow: boolean): Pitch {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };

  const surfaceTexture = keep(pitchTexture(anisotropy));
  const surface = new THREE.Mesh(
    keep(new THREE.PlaneGeometry((ARENA.halfLength + ARENA.goalDepth) * 2, ARENA.halfWidth * 2).rotateX(-Math.PI / 2)),
    keep(new THREE.MeshLambertMaterial({ map: surfaceTexture })),
  );
  surface.receiveShadow = receiveShadow;
  group.add(surface);

  const wood = keep(new THREE.MeshLambertMaterial({ color: WOOD, flatShading: true }));
  const snow = keep(new THREE.MeshLambertMaterial({ color: SNOW, flatShading: true }));
  const edges = segments();
  group.add(new THREE.Mesh(keep(merge(edges.map(edge => boxAlong(edge, BOARD_HEIGHT, 0.6, 0, 0.3)))), wood));
  group.add(new THREE.Mesh(keep(merge(edges.map(edge => boxAlong(edge, 0.28, 0.9, BOARD_HEIGHT, 0.3)))), snow));

  const adTexture = keep(boardTexture());
  const sideline = (ARENA.halfLength - ARENA.corner) * 2;
  adTexture.repeat.set(sideline / 18, 1);
  const adMaterial = keep(new THREE.MeshBasicMaterial({ map: adTexture }));
  const adGeometry = keep(new THREE.PlaneGeometry(sideline, BOARD_HEIGHT * 0.62));
  for (const sign of [-1, 1]) {
    const ad = new THREE.Mesh(adGeometry, adMaterial);
    ad.position.set(0, BOARD_HEIGHT * 0.5, sign * (ARENA.halfWidth - 0.02));
    ad.rotation.y = sign > 0 ? Math.PI : 0;
    group.add(ad);
  }

  group.add(new THREE.LineSegments(keep(wallFrame()), keep(new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.35 }))));
  if (preset.glassWalls) {
    const glass = new THREE.Mesh(keep(glassWalls()), keep(new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide })));
    glass.renderOrder = 2;
    group.add(glass);
  }

  const timber = keep(new THREE.MeshLambertMaterial({ color: TIMBER, flatShading: true }));
  const netMaterial = keep(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
  const strips: Record<KickoffSide, THREE.MeshBasicMaterial> = {
    a: keep(new THREE.MeshBasicMaterial({ color: ALPINE_TEAM_COLORS.a })),
    b: keep(new THREE.MeshBasicMaterial({ color: ALPINE_TEAM_COLORS.b })),
  };
  const backs: Record<KickoffSide, THREE.MeshBasicMaterial> = {
    a: keep(new THREE.MeshBasicMaterial({ color: ALPINE_TEAM_COLORS.a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })),
    b: keep(new THREE.MeshBasicMaterial({ color: ALPINE_TEAM_COLORS.b, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })),
  };
  const stripGeometry = keep(new THREE.BoxGeometry(0.2, 0.3, ARENA.goalHalfWidth * 2));
  const backGeometry = keep(new THREE.PlaneGeometry(ARENA.goalHalfWidth * 2, ARENA.goalHeight).rotateY(Math.PI / 2));
  for (const [side, direction] of [['a', -1], ['b', 1]] as const) {
    group.add(new THREE.Mesh(keep(goalFrame(direction)), timber));
    const cap = new THREE.Mesh(keep(new THREE.BoxGeometry(0.8, 0.22, ARENA.goalHalfWidth * 2 + 0.8)), snow);
    cap.position.set(direction * ARENA.halfLength, ARENA.goalHeight + 0.38, 0);
    group.add(cap);
    group.add(new THREE.LineSegments(keep(netGeometry(direction)), netMaterial));
    const strip = new THREE.Mesh(stripGeometry, strips[side]);
    strip.position.set(direction * (ARENA.halfLength - 0.35), ARENA.goalHeight - 0.35, 0);
    group.add(strip);
    const back = new THREE.Mesh(backGeometry, backs[side]);
    back.position.set(direction * (ARENA.halfLength + ARENA.goalDepth - 0.05), ARENA.goalHeight / 2, 0);
    group.add(back);
  }

  const base: Record<KickoffSide, THREE.Color> = { a: new THREE.Color(ALPINE_TEAM_COLORS.a), b: new THREE.Color(ALPINE_TEAM_COLORS.b) };
  const white = new THREE.Color(0xffffff);
  return {
    group,
    update(t, pulse) {
      for (const side of ['a', 'b'] as const) {
        const flash = pulse && defender(pulse.scorer) === side ? pulse.intensity * (0.5 + 0.5 * Math.sin(t * 40)) : 0;
        strips[side].color.copy(base[side]).lerp(white, flash);
        backs[side].opacity = 0.16 + flash * 0.4;
      }
    },
    dispose() {
      disposables.forEach(item => item.dispose());
    },
  };
}
