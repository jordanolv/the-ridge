import * as THREE from 'three';
import type { KickoffCar, KickoffDecal } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { carModel, taperAt, type CarModel, type Profile } from '../car-models';

export const CAR_PIVOT_HEIGHT = 0.55;

export interface CarMesh {
  group: THREE.Group;
  pivot: THREE.Group;
  flame: THREE.Group;
  dispose(): void;
}

const TEXTURE_SIZE = 256;
const HALF = TEXTURE_SIZE / 2;

function drawDecal(ctx: CanvasRenderingContext2D, decal: KickoffDecal, accent: string, number: string) {
  ctx.fillStyle = accent;
  ctx.strokeStyle = accent;
  const side = (h: number) => TEXTURE_SIZE - HALF * h;
  const top = (lateral: number) => HALF * (1 - lateral);
  switch (decal) {
    case 'stripes':
      ctx.fillRect(0, top(0.6), TEXTURE_SIZE, HALF * 0.07);
      ctx.fillRect(0, top(0.47), TEXTURE_SIZE, HALF * 0.07);
      ctx.fillRect(0, side(0.58), TEXTURE_SIZE, HALF * 0.1);
      break;
    case 'flames':
      for (const [base, height] of [[side(0.35), HALF * 0.38], [top(0.15), HALF * 0.7]] as const) {
        ctx.beginPath();
        ctx.moveTo(TEXTURE_SIZE, base);
        for (let tongue = 0; tongue < 5; tongue++) {
          const reach = TEXTURE_SIZE * (0.62 - 0.07 * (tongue % 3));
          const y = base - (height * (tongue + 0.5)) / 5;
          ctx.quadraticCurveTo(TEXTURE_SIZE - reach * 0.5, y + height * 0.12, TEXTURE_SIZE - reach, y);
          ctx.quadraticCurveTo(TEXTURE_SIZE - reach * 0.55, y - height * 0.02, TEXTURE_SIZE * 0.92, y - height / 10);
        }
        ctx.lineTo(TEXTURE_SIZE, base - height);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'checker': {
      const cell = 12;
      for (let x = 0; x < TEXTURE_SIZE; x += cell) {
        for (let row = 0; row < 3; row++) if ((x / cell + row) % 2 === 0) ctx.fillRect(x, side(0.42) + row * cell, cell, cell);
        for (let row = 0; row < 10; row++) if (x < TEXTURE_SIZE * 0.28 && (x / cell + row) % 2 === 0) ctx.fillRect(x, row * cell + 4, cell, cell);
      }
      break;
    }
    case 'number':
      ctx.beginPath();
      ctx.arc(TEXTURE_SIZE * 0.42, HALF / 2, HALF * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(TEXTURE_SIZE * 0.42, HALF / 2);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#0b1120';
      ctx.font = `900 ${HALF * 0.36}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(number, 0, 2);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(TEXTURE_SIZE * 0.5, side(0.55), HALF * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'wave':
      ctx.lineWidth = HALF * 0.09;
      for (const [center, amplitude] of [[side(0.5), HALF * 0.12], [top(0.5), HALF * 0.18]] as const) {
        ctx.beginPath();
        for (let x = 0; x <= TEXTURE_SIZE; x += 4) ctx.lineTo(x, center + Math.sin((x / TEXTURE_SIZE) * Math.PI * 4) * amplitude);
        ctx.stroke();
      }
      break;
    case 'none':
      break;
  }
}

export function decalTexture(car: KickoffCar, number: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = car.primary;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  drawDecal(ctx, car.decal, car.accent, number);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function profileHeight(profile: Profile): number {
  return Math.max(...profile.map(([, z]) => z));
}

export function projectDecal(geometry: THREE.BufferGeometry, length: number, width: number, height: number) {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(position.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    normal.subVectors(c, b).cross(edge.subVectors(a, b)).normalize();
    const lateral = Math.abs(normal.z) > 0.6;
    for (let k = 0; k < 3; k++) {
      const u = (position.getX(i + k) + length / 2) / length;
      const v = lateral ? 0.5 * Math.min(1, Math.max(0, position.getY(i + k) / height)) : 0.5 + 0.5 * Math.min(1, Math.max(0, position.getZ(i + k) / width + 0.5));
      uv[(i + k) * 2] = u;
      uv[(i + k) * 2 + 1] = v;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function extrude(model: CarModel, profile: Profile, widthRatio: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([x, z]) => new THREE.Vector2(x, z)));
  const width = model.width * widthRatio;
  let geometry: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: width, steps: 1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 });
  if (geometry.index) geometry = geometry.toNonIndexed();
  geometry.translate(0, 0, -width / 2);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    position.setZ(i, position.getZ(i) * taperAt(model, x) * (1 - 0.1 * Math.max(0, y / height)));
  }

  projectDecal(geometry, model.length, model.width, height);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildCar(car: KickoffCar, number = '7'): CarMesh {
  const model = carModel(car.body);
  const height = profileHeight(model.cabin);
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T) => {
    owned.push(item);
    return item;
  };

  const texture = own(decalTexture(car, number));
  const paint = own(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.42, metalness: 0.3, flatShading: true }));
  const glass = own(new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.12, metalness: 0.7, emissive: 0x0c1a36, flatShading: true }));
  const rubber = own(new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.9 }));
  const trim = own(new THREE.MeshStandardMaterial({ color: new THREE.Color(car.accent), roughness: 0.35, metalness: 0.5 }));

  const body = new THREE.Group();
  body.position.y = -CAR_PIVOT_HEIGHT;
  body.add(new THREE.Mesh(own(extrude(model, model.hull, 1, height)), paint));
  body.add(new THREE.Mesh(own(extrude(model, model.cabin, model.cabinWidth, height)), glass));

  const tire = own(new THREE.CylinderGeometry(model.wheelRadius, model.wheelRadius, 0.3, 14));
  tire.rotateX(Math.PI / 2);
  const hub = own(new THREE.CylinderGeometry(model.wheelRadius * 0.5, model.wheelRadius * 0.5, 0.32, 8));
  hub.rotateX(Math.PI / 2);
  for (const x of model.axles) {
    for (const sign of [-1, 1]) {
      const z = sign * ((model.width / 2) * taperAt(model, x) - 0.08);
      const wheel = new THREE.Mesh(tire, rubber);
      wheel.position.set(x, model.wheelRadius, z);
      const cap = new THREE.Mesh(hub, trim);
      cap.position.set(x, model.wheelRadius, z + sign * 0.01);
      body.add(wheel, cap);
    }
  }

  if (model.spoiler) {
    const wing = new THREE.Mesh(own(new THREE.BoxGeometry(0.26, 0.05, model.width * 0.92)), trim);
    wing.position.set(model.spoiler.x, model.spoiler.z, 0);
    body.add(wing);
    const strut = own(new THREE.BoxGeometry(0.06, model.spoiler.z - 0.5, 0.06));
    for (const sign of [-1, 1]) {
      const post = new THREE.Mesh(strut, trim);
      post.position.set(model.spoiler.x + 0.04, (model.spoiler.z + 0.5) / 2, sign * model.width * 0.3);
      body.add(post);
    }
  }

  const flame = new THREE.Group();
  const outer = new THREE.Mesh(own(new THREE.ConeGeometry(0.26, 1.5, 10)), own(new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })));
  const inner = new THREE.Mesh(own(new THREE.ConeGeometry(0.13, 0.9, 8)), own(new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })));
  outer.rotation.z = Math.PI / 2;
  inner.rotation.z = Math.PI / 2;
  outer.position.x = -0.75;
  inner.position.x = -0.45;
  flame.add(outer, inner);
  flame.position.set(-model.length / 2 - 0.05, 0.48 - CAR_PIVOT_HEIGHT, 0);
  flame.visible = false;

  const pivot = new THREE.Group();
  pivot.add(body, flame);
  const group = new THREE.Group();
  group.add(pivot);

  return {
    group,
    pivot,
    flame,
    dispose: () => owned.forEach(item => item.dispose()),
  };
}

export function carNumber(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return String(1 + (hash % 99));
}
