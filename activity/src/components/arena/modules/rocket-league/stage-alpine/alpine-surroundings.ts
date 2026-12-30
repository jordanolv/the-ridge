import * as THREE from 'three';
import { merge } from './geometry';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants';
import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { ALPINE_TEAM_COLORS } from './alpine-pitch';
import { seededRandom, type QualityPreset } from './quality';

export const SKY_TOP = 0x2c4f86;
export const HORIZON = 0xf1d9c4;
const CONCRETE = 0x6f7f96;
const STEP_SNOW = 0xe9eff6;
const JACKETS = [0xe11d48, 0xfacc15, 0x2563eb, 0xf8fafc, 0x16a34a, 0xf97316, 0x7c3aed, 0x0ea5e9, 0x1f2937];
const TIER_DEPTH = 2.2;
const TIER_RISE = 1.5;
const SEAT_SPACING = 0.75;

export interface Surroundings {
  group: THREE.Group;
  update(t: number, cheer: number, pointScale: number): void;
  setScore(score: readonly [number, number]): void;
  dispose(): void;
}

interface Stand {
  length: number;
  tiers: number;
  position: [number, number];
  facing: number;
  roof: boolean;
}

const STANDS: Stand[] = [
  { length: 96, tiers: 6, position: [0, -(ARENA.halfWidth + 3)], facing: 0, roof: true },
  { length: 52, tiers: 4, position: [-(ARENA.halfLength + ARENA.goalDepth + 3), 0], facing: Math.PI / 2, roof: false },
  { length: 52, tiers: 4, position: [ARENA.halfLength + ARENA.goalDepth + 3, 0], facing: -Math.PI / 2, roof: false },
];

function skyDome(): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(900, 24, 14);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const top = new THREE.Color(SKY_TOP);
  const horizon = new THREE.Color(HORIZON);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const height = Math.max(0, position.getY(i) / 900);
    color.copy(horizon).lerp(top, Math.pow(height, 0.55));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}

function standGeometry(stand: Stand): { body: THREE.BufferGeometry; steps: THREE.BufferGeometry; seats: THREE.Vector3[] } {
  const bodies: THREE.BufferGeometry[] = [];
  const steps: THREE.BufferGeometry[] = [];
  const seats: THREE.Vector3[] = [];
  for (let tier = 0; tier < stand.tiers; tier++) {
    const height = 1 + tier * TIER_RISE;
    const offset = tier * TIER_DEPTH + TIER_DEPTH / 2;
    bodies.push(new THREE.BoxGeometry(stand.length, height, TIER_DEPTH).translate(0, height / 2, -offset));
    steps.push(new THREE.BoxGeometry(stand.length, 0.12, TIER_DEPTH * 0.45).translate(0, height + 0.06, -offset + TIER_DEPTH * 0.25));
    for (let x = -stand.length / 2 + 0.8; x < stand.length / 2 - 0.8; x += SEAT_SPACING) seats.push(new THREE.Vector3(x, height + 0.45, -offset - 0.25));
  }
  const back = stand.tiers * TIER_DEPTH;
  const wallHeight = 1 + stand.tiers * TIER_RISE + 2.5;
  bodies.push(new THREE.BoxGeometry(stand.length + 1, wallHeight, 0.8).translate(0, wallHeight / 2, -back - 0.4));
  if (stand.roof) {
    const length = stand.length + 4;
    const profile = new THREE.Shape([new THREE.Vector2(-1.5, 0), new THREE.Vector2(back + 2, 0), new THREE.Vector2(back / 2, 6)]);
    steps.push(new THREE.ExtrudeGeometry(profile, { depth: length, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-length / 2, wallHeight + 3, 0));
    for (const x of [-stand.length / 2, 0, stand.length / 2]) bodies.push(new THREE.BoxGeometry(0.6, wallHeight + 3, 0.6).translate(x, (wallHeight + 3) / 2, -0.6));
  }
  return { body: merge(bodies), steps: merge(steps), seats };
}

function placeStand(geometry: THREE.BufferGeometry, stand: Stand) {
  geometry.rotateY(stand.facing);
  geometry.translate(stand.position[0], 0, stand.position[1]);
  return geometry;
}

function mountainRange(random: () => number, count: number, radius: [number, number], height: [number, number], base: [number, number]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rock = new THREE.Color(0x52627a);
  const shade = new THREE.Color(0x3b475a);
  const snow = new THREE.Color(0xf6f9fc);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const angle = ((i + random() * 0.6) / count) * Math.PI * 2;
    const distance = radius[0] + random() * (radius[1] - radius[0]);
    const peak = height[0] + random() * (height[1] - height[0]);
    const width = base[0] + random() * (base[1] - base[0]);
    const cone = new THREE.ConeGeometry(width, peak, 7, 3).toNonIndexed();
    const position = cone.getAttribute('position');
    const seed = random() * 1000;
    for (let v = 0; v < position.count; v++) {
      const x = position.getX(v);
      const y = position.getY(v);
      const z = position.getZ(v);
      const key = Math.round(x * 10) * 73856093 + Math.round(y * 10) * 19349663 + Math.round(z * 10) * 83492791 + seed;
      const jitter = Math.sin(key) * 0.5 + 0.5;
      const level = (y + peak / 2) / peak;
      if (level < 0.98) position.setXYZ(v, x * (0.85 + jitter * 0.3), y + (level > 0.05 ? (jitter - 0.5) * peak * 0.08 : 0), z * (0.85 + jitter * 0.3));
    }
    cone.computeVertexNormals();
    const colors = new Float32Array(position.count * 3);
    const snowline = 0.42 + random() * 0.18;
    for (let face = 0; face < position.count; face += 3) {
      const level = (Math.max(position.getY(face), position.getY(face + 1), position.getY(face + 2)) + peak / 2) / peak;
      color.copy(level > snowline ? snow : face % 2 ? rock : shade);
      for (let k = 0; k < 3; k++) colors.set([color.r, color.g, color.b], (face + k) * 3);
    }
    cone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cone.translate(Math.cos(angle) * distance, peak / 2 - 4, Math.sin(angle) * distance);
    parts.push(cone);
  }
  return merge(parts);
}

function treeSpots(random: () => number, count: number): THREE.Matrix4[] {
  const spots: THREE.Matrix4[] = [];
  let attempts = 0;
  while (spots.length < count && attempts++ < count * 40) {
    const angle = random() * Math.PI * 2;
    const distance = 82 + random() * 140;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const behindStands = z < -58 || Math.abs(x) > 84 || z > 110;
    if (!behindStands) continue;
    const height = 7 + random() * 6;
    const width = 2 + random() * 1.4;
    spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI), new THREE.Vector3(width, height, width)));
  }
  return spots;
}

function scoreboardTexture(names: Record<KickoffSide, string>, score: readonly [number, number], canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0b1a2e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('▲ THE RIDGE · ARÈNE', canvas.width / 2, 34);
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${score[0]} – ${score[1]}`, canvas.width / 2, 122);
  ctx.font = 'bold 34px system-ui, sans-serif';
  for (const [side, x] of [['a', 115], ['b', canvas.width - 115]] as const) {
    ctx.fillStyle = ALPINE_TEAM_COLORS[side];
    ctx.fillText(names[side].slice(0, 12).toUpperCase(), x, 122);
  }
}

const SNOW_VERTEX = `
uniform float uTime;
uniform float uScale;
attribute float aSeed;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * (3.0 + aSeed * 2.5), 90.0) - 5.0;
  p.x += sin(uTime * 0.7 + aSeed * 31.0) * 1.6;
  p.z += cos(uTime * 0.5 + aSeed * 17.0) * 1.2;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, (0.1 + aSeed * 0.12) * uScale / -mv.z);
  vAlpha = clamp(1.0 - (-mv.z) / 260.0, 0.0, 1.0);
}`;

const SNOW_FRAGMENT = `
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * (1.0 - r * 4.0) * 0.9);
}`;

export function buildSurroundings(preset: QualityPreset, names: Record<KickoffSide, string>): Surroundings {
  const group = new THREE.Group();
  const random = seededRandom(0x5e1d9e);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };

  const sky = skyDome();
  keep(sky.geometry);
  keep(sky.material as THREE.Material);
  group.add(sky);

  const ground = new THREE.Mesh(keep(new THREE.CircleGeometry(700, 32).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0xe6edf5 })));
  ground.position.y = -0.05;
  group.add(ground);

  const concrete = keep(new THREE.MeshLambertMaterial({ color: CONCRETE, flatShading: true }));
  const snowSteps = keep(new THREE.MeshLambertMaterial({ color: STEP_SNOW, flatShading: true }));
  const crowdGeometry = keep(new THREE.BoxGeometry(0.5, 0.85, 0.42));
  const crowdMaterial = keep(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const crowds: THREE.InstancedMesh[] = [];
  const totalSeats = STANDS.reduce((sum, stand) => sum + Math.floor((stand.length / SEAT_SPACING) * stand.tiers), 0);
  const fill = Math.min(1, preset.crowd / totalSeats);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (const stand of STANDS) {
    const { body, steps, seats } = standGeometry(stand);
    group.add(new THREE.Mesh(keep(placeStand(body, stand)), concrete));
    group.add(new THREE.Mesh(keep(placeStand(steps, stand)), snowSteps));
    const taken = seats.filter(() => random() < fill);
    const crowd = new THREE.InstancedMesh(crowdGeometry, crowdMaterial, Math.max(1, taken.length));
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), stand.facing);
    taken.forEach((seat, index) => {
      const scale = 0.85 + random() * 0.3;
      seat.x += (random() - 0.5) * 0.25;
      matrix.compose(seat.clone().applyQuaternion(rotation).add(new THREE.Vector3(stand.position[0], 0, stand.position[1])), rotation, new THREE.Vector3(1, scale, 1));
      crowd.setMatrixAt(index, matrix);
      crowd.setColorAt(index, color.setHex(JACKETS[Math.floor(random() * JACKETS.length)]));
    });
    crowd.count = taken.length;
    crowds.push(crowd);
    group.add(crowd);
  }

  const ranges = new THREE.Mesh(
    keep(merge([mountainRange(random, 18, [260, 340], [80, 160], [55, 90]), mountainRange(random, 11, [480, 560], [190, 260], [120, 170])])),
    keep(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })),
  );
  group.add(ranges);

  const spots = treeSpots(random, preset.trees);
  const foliage = keep(new THREE.MeshLambertMaterial({ color: 0x1f4d3a, flatShading: true }));
  const crown = keep(new THREE.MeshLambertMaterial({ color: 0x2b6048, flatShading: true }));
  const treeSnow = keep(new THREE.MeshLambertMaterial({ color: 0xf1f5f9, flatShading: true }));
  for (const [geometry, material] of [
    [new THREE.ConeGeometry(1, 0.7, 7).translate(0, 0.35, 0), foliage],
    [new THREE.ConeGeometry(0.72, 0.55, 7).translate(0, 0.68, 0), crown],
    [new THREE.ConeGeometry(0.34, 0.24, 7).translate(0, 0.9, 0), treeSnow],
  ] as const) {
    const trees = keep(new THREE.InstancedMesh(keep(geometry), material, Math.max(1, spots.length)));
    spots.forEach((spot, index) => trees.setMatrixAt(index, spot));
    trees.count = spots.length;
    group.add(trees);
  }

  const poles: THREE.BufferGeometry[] = [];
  const heads: THREE.BufferGeometry[] = [];
  const glareTexture = keep(glare());
  const glareMaterial = keep(new THREE.SpriteMaterial({ map: glareTexture, color: 0xfff1d6, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  for (const [x, z] of [[-74, -56], [74, -56], [-74, 56], [74, 56]]) {
    poles.push(new THREE.CylinderGeometry(0.6, 0.9, 44, 6).translate(x, 22, z));
    const head = new THREE.BoxGeometry(7, 3.2, 0.8);
    head.lookAt(new THREE.Vector3(-x, -30, -z));
    heads.push(head.translate(x, 45, z));
    const sprite = new THREE.Sprite(glareMaterial);
    sprite.position.set(x * 0.98, 45, z * 0.98);
    sprite.scale.setScalar(16);
    group.add(sprite);
  }
  group.add(new THREE.Mesh(keep(merge(poles)), keep(new THREE.MeshLambertMaterial({ color: 0x4b5563 }))));
  group.add(new THREE.Mesh(keep(merge(heads)), keep(new THREE.MeshBasicMaterial({ color: 0xfff6e0 }))));

  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 680;
  boardCanvas.height = 168;
  scoreboardTexture(names, [0, 0], boardCanvas);
  const boardTexture = keep(new THREE.CanvasTexture(boardCanvas));
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(keep(new THREE.PlaneGeometry(32, 8)), keep(new THREE.MeshBasicMaterial({ map: boardTexture })));
  board.position.set(0, 1 + STANDS[0].tiers * TIER_RISE + 8.5, -(ARENA.halfWidth + 3) + 2.5);
  group.add(board);
  let shownScore = '0-0';

  const flakes = preset.snowflakes;
  const flakePositions = new Float32Array(flakes * 3);
  const seeds = new Float32Array(flakes);
  for (let i = 0; i < flakes; i++) {
    flakePositions.set([(random() - 0.5) * 220, random() * 90, (random() - 0.5) * 170], i * 3);
    seeds[i] = random();
  }
  const snowGeometry = keep(new THREE.BufferGeometry());
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(flakePositions, 3));
  snowGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const snowMaterial = keep(new THREE.ShaderMaterial({ vertexShader: SNOW_VERTEX, fragmentShader: SNOW_FRAGMENT, transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uScale: { value: 400 } } }));
  const snowfall = new THREE.Points(snowGeometry, snowMaterial);
  snowfall.frustumCulled = false;
  group.add(snowfall);

  return {
    group,
    update(t, cheer, pointScale) {
      snowMaterial.uniforms.uTime.value = t;
      snowMaterial.uniforms.uScale.value = pointScale;
      crowds.forEach((crowd, index) => (crowd.position.y = cheer > 0 ? Math.abs(Math.sin(t * 13 + index * 1.7)) * 0.55 * cheer : 0));
    },
    setScore(score) {
      const key = `${score[0]}-${score[1]}`;
      if (key === shownScore) return;
      shownScore = key;
      scoreboardTexture(names, score, boardCanvas);
      boardTexture.needsUpdate = true;
    },
    dispose() {
      crowds.forEach(crowd => crowd.dispose());
      disposables.forEach(item => item.dispose());
    },
  };
}

function glare(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,240,210,0.5)');
  gradient.addColorStop(1, 'rgba(255,240,210,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
