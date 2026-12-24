import * as THREE from 'three';
import { FIELD } from '../../../../../../../src/features/arena/modules/rocket-league/engine/match-engine';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants';

export const GOAL = { height: 8, depth: 6, halfWidth: FIELD.goalHalfWidth } as const;
export const WALL_HEIGHT = ARENA.ceiling;
export const TEAM_COLORS = { a: '#3b82f6', b: '#f97316' } as const;

const CORNER = 9;
const TURF_SCALE = 9;

export interface Arena {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
}

function turfTexture(): THREE.CanvasTexture {
  const width = (FIELD.halfLength + GOAL.depth) * 2 * TURF_SCALE;
  const height = FIELD.halfWidth * 2 * TURF_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const toX = (x: number) => (x + FIELD.halfLength + GOAL.depth) * TURF_SCALE;
  const toY = (y: number) => (y + FIELD.halfWidth) * TURF_SCALE;

  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  const outline: [number, number][] = [
    [-FIELD.halfLength + CORNER, -FIELD.halfWidth],
    [FIELD.halfLength - CORNER, -FIELD.halfWidth],
    [FIELD.halfLength, -FIELD.halfWidth + CORNER],
    [FIELD.halfLength, FIELD.halfWidth - CORNER],
    [FIELD.halfLength - CORNER, FIELD.halfWidth],
    [-FIELD.halfLength + CORNER, FIELD.halfWidth],
    [-FIELD.halfLength, FIELD.halfWidth - CORNER],
    [-FIELD.halfLength, -FIELD.halfWidth + CORNER],
  ];
  outline.forEach(([x, y], index) => (index ? ctx.lineTo(toX(x), toY(y)) : ctx.moveTo(toX(x), toY(y))));
  ctx.closePath();
  ctx.clip();
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#14532d' : '#166534';
    ctx.fillRect(toX(-FIELD.halfLength + (i * FIELD.halfLength * 2) / stripes), 0, (FIELD.halfLength * 2 * TURF_SCALE) / stripes + 1, height);
  }
  for (const [side, from, to] of [['a', -FIELD.halfLength, 0], ['b', 0, FIELD.halfLength]] as const) {
    const gradient = ctx.createLinearGradient(toX(from), 0, toX(to), 0);
    const tint = `${TEAM_COLORS[side]}55`;
    gradient.addColorStop(side === 'a' ? 0 : 1, tint);
    gradient.addColorStop(side === 'a' ? 1 : 0, `${TEAM_COLORS[side]}00`);
    ctx.fillStyle = gradient;
    ctx.fillRect(toX(from), 0, (to - from) * TURF_SCALE, height);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 0.45 * TURF_SCALE;
  ctx.beginPath();
  outline.forEach(([x, y], index) => (index ? ctx.lineTo(toX(x), toY(y)) : ctx.moveTo(toX(x), toY(y))));
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(-FIELD.halfWidth));
  ctx.lineTo(toX(0), toY(FIELD.halfWidth));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(toX(0), toY(0), 9 * TURF_SCALE, 0, Math.PI * 2);
  ctx.stroke();
  for (const sign of [-1, 1]) {
    const line = toX(sign * FIELD.halfLength);
    const box = toX(sign * (FIELD.halfLength - 11));
    ctx.beginPath();
    ctx.moveTo(line, toY(-17));
    ctx.lineTo(box, toY(-17));
    ctx.lineTo(box, toY(17));
    ctx.lineTo(line, toY(17));
    ctx.stroke();
    ctx.fillStyle = `${sign < 0 ? TEAM_COLORS.a : TEAM_COLORS.b}44`;
    ctx.fillRect(Math.min(line, toX(sign * (FIELD.halfLength + GOAL.depth))), toY(-GOAL.halfWidth), GOAL.depth * TURF_SCALE, GOAL.halfWidth * 2 * TURF_SCALE);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function netTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(32, 64);
  ctx.moveTo(0, 32);
  ctx.lineTo(64, 32);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

const BIG_PADS: [number, number][] = [[-42, -28], [42, -28], [-42, 28], [42, 28], [0, -31], [0, 31]];
const SMALL_PADS: [number, number][] = [
  [-24, -12], [-24, 12], [24, -12], [24, 12], [-12, 0], [12, 0], [0, -18], [0, 18],
  [-36, 0], [36, 0], [-14, -26], [14, -26], [-14, 26], [14, 26], [-46, -10], [-46, 10], [46, -10], [46, 10],
];

export function buildArena(): Arena {
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T) => {
    owned.push(item);
    return item;
  };
  const group = new THREE.Group();

  const floorLength = (FIELD.halfLength + GOAL.depth) * 2;
  const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(floorLength, FIELD.halfWidth * 2)), own(new THREE.MeshStandardMaterial({ map: own(turfTexture()), roughness: 0.95 })));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const apron = new THREE.Mesh(own(new THREE.PlaneGeometry(420, 420)), own(new THREE.MeshBasicMaterial({ color: 0x04060c })));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  group.add(apron);

  const glass = own(new THREE.MeshStandardMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.1, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  const edgeMaterial = own(new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.6 }));
  const panel = (from: [number, number], to: [number, number], bottom = 0, top = WALL_HEIGHT) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const mesh = new THREE.Mesh(own(new THREE.PlaneGeometry(length, top - bottom)), glass);
    mesh.position.set((from[0] + to[0]) / 2, (bottom + top) / 2, (from[1] + to[1]) / 2);
    mesh.rotation.y = -Math.atan2(to[1] - from[1], to[0] - from[0]);
    group.add(mesh);
  };
  const L = FIELD.halfLength;
  const W = FIELD.halfWidth;
  panel([-L + CORNER, -W], [L - CORNER, -W]);
  panel([L - CORNER, W], [-L + CORNER, W]);
  for (const sign of [-1, 1]) {
    panel([sign * (L - CORNER), -W], [sign * L, -W + CORNER]);
    panel([sign * L, W - CORNER], [sign * (L - CORNER), W]);
    panel([sign * L, -W + CORNER], [sign * L, -GOAL.halfWidth]);
    panel([sign * L, GOAL.halfWidth], [sign * L, W - CORNER]);
    panel([sign * L, -GOAL.halfWidth], [sign * L, GOAL.halfWidth], GOAL.height, WALL_HEIGHT);
  }

  const rim: number[] = [];
  const corners: [number, number][] = [[-L + CORNER, -W], [L - CORNER, -W], [L, -W + CORNER], [L, W - CORNER], [L - CORNER, W], [-L + CORNER, W], [-L, W - CORNER], [-L, -W + CORNER]];
  corners.forEach(([x, z], index) => {
    const [nx, nz] = corners[(index + 1) % corners.length];
    rim.push(x, WALL_HEIGHT, z, nx, WALL_HEIGHT, nz, x, 0.05, z, nx, 0.05, nz);
  });
  const rimGeometry = own(new THREE.BufferGeometry());
  rimGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3));
  group.add(new THREE.LineSegments(rimGeometry, edgeMaterial));

  const post = own(new THREE.CylinderGeometry(0.32, 0.32, GOAL.height, 10));
  const bar = own(new THREE.CylinderGeometry(0.32, 0.32, GOAL.halfWidth * 2, 10));
  bar.rotateX(Math.PI / 2);
  for (const [side, sign] of [['a', -1], ['b', 1]] as const) {
    const color = TEAM_COLORS[side];
    const frame = own(new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.6 }));
    for (const z of [-GOAL.halfWidth, GOAL.halfWidth]) {
      const upright = new THREE.Mesh(post, frame);
      upright.position.set(sign * L, GOAL.height / 2, z);
      group.add(upright);
    }
    const crossbar = new THREE.Mesh(bar, frame);
    crossbar.position.set(sign * L, GOAL.height, 0);
    group.add(crossbar);

    const net = own(netTexture(color));
    net.repeat.set(6, 3);
    const netMaterial = own(new THREE.MeshBasicMaterial({ map: net, transparent: true, side: THREE.DoubleSide, depthWrite: false, color }));
    const box = new THREE.Mesh(own(new THREE.BoxGeometry(GOAL.depth, GOAL.height, GOAL.halfWidth * 2)), netMaterial);
    box.position.set(sign * (L + GOAL.depth / 2), GOAL.height / 2, 0);
    group.add(box);
  }

  const padBase = own(new THREE.CylinderGeometry(1.4, 1.6, 0.18, 16));
  const smallBase = own(new THREE.CylinderGeometry(0.7, 0.8, 0.12, 12));
  const padMaterial = own(new THREE.MeshStandardMaterial({ color: 0x3a2a12, emissive: 0xffa53a, emissiveIntensity: 0.45 }));
  const orbMaterial = own(new THREE.MeshBasicMaterial({ color: 0xffc061, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  const orb = own(new THREE.IcosahedronGeometry(0.75, 1));
  const orbs: THREE.Mesh[] = [];
  for (const [x, z] of BIG_PADS) {
    const base = new THREE.Mesh(padBase, padMaterial);
    base.position.set(x, 0.09, z);
    const glow = new THREE.Mesh(orb, orbMaterial);
    glow.position.set(x, 1.4, z);
    orbs.push(glow);
    group.add(base, glow);
  }
  for (const [x, z] of SMALL_PADS) {
    const base = new THREE.Mesh(smallBase, padMaterial);
    base.position.set(x, 0.06, z);
    group.add(base);
  }

  const lightStrip = own(new THREE.MeshBasicMaterial({ color: 0xbfe3ff }));
  const strip = own(new THREE.BoxGeometry(14, 0.5, 0.5));
  for (const x of [-34, -12, 12, 34]) {
    const lamp = new THREE.Mesh(strip, lightStrip);
    lamp.position.set(x, 30, -W - 22);
    group.add(lamp);
  }
  const stands = own(new THREE.MeshStandardMaterial({ color: 0x0c1324, roughness: 1, side: THREE.BackSide }));
  const bowl = new THREE.Mesh(own(new THREE.CylinderGeometry(118, 92, 36, 24, 1, true)), stands);
  bowl.scale.set(1, 1, 0.78);
  bowl.position.y = 14;
  group.add(bowl);

  return {
    group,
    update(t) {
      orbs.forEach((glow, index) => {
        glow.position.y = 1.4 + Math.sin(t * 2 + index) * 0.25;
        glow.rotation.y = t + index;
      });
    },
    dispose: () => owned.forEach(item => item.dispose()),
  };
}
