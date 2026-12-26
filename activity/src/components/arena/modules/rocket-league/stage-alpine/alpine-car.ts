import * as THREE from 'three';
import type { KickoffCar, KickoffCarBody } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { merge } from './geometry';
import { decalTexture, projectDecal } from '../stage/car-mesh';

export const WHEEL_RADIUS = 0.62;
const PIVOT_HEIGHT = 0.9;

const PROPORTIONS: Record<KickoffCarBody, { length: number; cabin: number }> = {
  octane: { length: 1, cabin: 1.05 },
  fennec: { length: 1, cabin: 0.95 },
  dominus: { length: 1.08, cabin: 0.82 },
  plank: { length: 1.12, cabin: 0.72 },
  breakout: { length: 1.1, cabin: 0.8 },
  hybrid: { length: 1.04, cabin: 0.92 },
  merc: { length: 1, cabin: 1.25 },
};

export interface RidgeRunner {
  group: THREE.Group;
  pivot: THREE.Group;
  nozzle: THREE.Vector3;
  setBoost(on: boolean, t: number): void;
  setShadowCaster(enabled: boolean): void;
  dispose(): void;
}

function plateTexture(number: string, team: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = team;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(32, 32, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f1e33';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(number, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function flameGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.ConeGeometry(0.36, 2.4, 8, 1, true).rotateZ(Math.PI / 2).translate(-1.2, 0, 0);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const core = new THREE.Color(0xe0fbff);
  const tip = new THREE.Color(0x0b3a66);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    color.copy(core).lerp(tip, Math.min(1, -position.getX(i) / 2.4));
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const PAINT_BOTTOM = 0.41;
const PAINT_HEIGHT = 0.76;
const PAINT_WIDTH = 2.42;

function paintable(geometry: THREE.BufferGeometry, length: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.translate(0, -PAINT_BOTTOM, 0);
  projectDecal(flat, length, PAINT_WIDTH, PAINT_HEIGHT);
  return flat.translate(0, PAINT_BOTTOM, 0);
}

export function buildRidgeRunner(car: KickoffCar, team: string, number: string, standard: boolean): RidgeRunner {
  const shape = PROPORTIONS[car.body] ?? PROPORTIONS.octane;
  const length = 4.6 * shape.length;
  const half = length / 2;
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  const chassis = new THREE.Group();
  pivot.position.y = PIVOT_HEIGHT;
  chassis.position.y = -PIVOT_HEIGHT;
  pivot.add(chassis);
  group.add(pivot);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };
  const material = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
    keep(standard ? new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15, flatShading: true, ...extra }) : new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: extra.emissive ?? 0x000000, map: extra.map ?? null }));

  const body: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(length, 0.62, 2.3).translate(0, 0.72, 0),
    new THREE.BoxGeometry(length * 0.86, 0.2, 2.42).translate(-0.05, 1.06, 0),
  ];
  for (const x of [half - 0.95, -half + 0.95]) for (const z of [-1.18, 1.18]) body.push(new THREE.BoxGeometry(1.5, 0.42, 0.42).translate(x, 1.02, z));

  const cabinHeight = 0.82 * shape.cabin;
  const profile = new THREE.Shape([new THREE.Vector2(-1.75, 0), new THREE.Vector2(-1.35, cabinHeight), new THREE.Vector2(0.35, cabinHeight), new THREE.Vector2(1.2, 0)]);
  const cabin = new THREE.ExtrudeGeometry(profile, { depth: 1.9, bevelEnabled: false }).translate(-0.1, 1.15, -0.95);
  const roof = new THREE.BoxGeometry(1.5, 0.1, 1.7).translate(-0.6, 1.15 + cabinHeight + 0.05, 0);

  const plough = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.95, 0), new THREE.Vector2(0, 0.75)]);
  const accent: THREE.BufferGeometry[] = [
    new THREE.ExtrudeGeometry(plough, { depth: 2.6, bevelEnabled: false }).translate(half - 0.15, 0.32, -1.3),
    new THREE.BoxGeometry(0.4, 0.5, 2.5).translate(-half + 0.1, 1.05, 0),
  ];
  const dark: THREE.BufferGeometry[] = [cabin];
  const tire = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.55, 10).rotateX(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.26, 0.26, 0.6, 6).rotateX(Math.PI / 2);
  for (const x of [half - 0.95, -half + 0.95]) {
    for (const z of [-1.2, 1.2]) {
      dark.push(tire.clone().translate(x, WHEEL_RADIUS, z));
      accent.push(hub.clone().translate(x, WHEEL_RADIUS, z));
    }
  }
  dark.push(new THREE.CylinderGeometry(0.3, 0.4, 0.5, 8).rotateZ(Math.PI / 2).translate(-half - 0.1, 0.8, 0));
  tire.dispose();
  hub.dispose();

  const parts: [THREE.BufferGeometry[], THREE.Material][] = [
    [body.concat(roof), material(0xffffff, { map: keep(decalTexture(car, number)) })],
    [accent, material(car.accent)],
    [dark, material(0x161b24, { roughness: 0.3, metalness: 0.35 })],
  ];
  const meshes: THREE.Mesh[] = [];
  for (const [index, [geometries, surface]] of parts.entries()) {
    const merged = keep(index === 0 ? paintable(merge(geometries), length) : merge(geometries));
    const mesh = new THREE.Mesh(merged, surface);
    geometries.forEach(geometry => geometry.dispose());
    meshes.push(mesh);
    chassis.add(mesh);
  }

  const lightBar = new THREE.Mesh(keep(new THREE.BoxGeometry(0.28, 0.2, 1.75)), keep(new THREE.MeshBasicMaterial({ color: team })));
  lightBar.position.set(-0.05, 1.15 + cabinHeight + 0.2, 0);
  chassis.add(lightBar);

  const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ map: keep(plateTexture(number, team)), transparent: true })));
  plate.position.set(-0.85, 1.15 + cabinHeight + 0.11, 0);
  plate.rotation.y = -Math.PI / 2;
  chassis.add(plate);

  const flameMaterial = keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const flame = new THREE.Mesh(keep(flameGeometry()), flameMaterial);
  flame.position.set(-half - 0.35, 0.8, 0);
  flame.visible = false;
  chassis.add(flame);

  return {
    group,
    pivot,
    nozzle: new THREE.Vector3(-half - 0.6, 0.8, 0),
    setBoost(on, t) {
      flame.visible = on;
      if (on) flame.scale.set(0.8 + 0.35 * Math.abs(Math.sin(t * 57)), 1 + 0.12 * Math.sin(t * 91), 1 + 0.12 * Math.sin(t * 91));
    },
    setShadowCaster(enabled) {
      meshes.forEach(mesh => (mesh.castShadow = enabled));
    },
    dispose() {
      disposables.forEach(item => item.dispose());
    },
  };
}
