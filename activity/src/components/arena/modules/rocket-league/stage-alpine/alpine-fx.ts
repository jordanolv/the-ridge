import * as THREE from 'three';
import { hashed } from './quality';

export function softDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function blobShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(30,45,75,0.55)');
  gradient.addColorStop(0.6, 'rgba(30,45,75,0.25)');
  gradient.addColorStop(1, 'rgba(30,45,75,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class GlowPoints {
  readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private used = 0;

  constructor(capacity: number, size: number, texture: THREE.Texture) {
    this.geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.PointsMaterial({ map: texture, size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  get capacity() {
    return this.positions.length / 3;
  }

  begin() {
    this.used = 0;
  }

  add(x: number, y: number, z: number, color: THREE.Color, strength: number) {
    if (this.used >= this.capacity) return;
    this.positions.set([x, y, z], this.used * 3);
    this.colors.set([color.r * strength, color.g * strength, color.b * strength], this.used * 3);
    this.used++;
  }

  end() {
    this.geometry.setDrawRange(0, this.used);
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export interface PowderStyle {
  color: THREE.Color;
  count: number;
  speed: number;
  lift: number;
  gravity: number;
  lifetime: number;
}

export function emitPowder(target: GlowPoints, origin: THREE.Vector3, age: number, style: PowderStyle, salt: number) {
  const life = age / style.lifetime;
  if (life >= 1) return;
  const white = new THREE.Color(0xffffff);
  const mixed = new THREE.Color();
  const drag = (1 - Math.exp(-age * 2.4)) / 2.4;
  for (let i = 0; i < style.count; i++) {
    const theta = hashed(i, salt) * Math.PI * 2;
    const phi = Math.acos(1 - 2 * hashed(i, salt + 1));
    const speed = style.speed * (0.35 + 0.65 * hashed(i, salt + 2));
    const vx = Math.sin(phi) * Math.cos(theta) * speed;
    const vy = Math.abs(Math.cos(phi)) * speed * style.lift;
    const vz = Math.sin(phi) * Math.sin(theta) * speed;
    const y = Math.max(0.1, origin.y + vy * drag - 0.5 * style.gravity * age * age);
    mixed.copy(style.color).lerp(white, hashed(i, salt + 3) * 0.7);
    target.add(origin.x + vx * drag, y, origin.z + vz * drag, mixed, (1 - life) * (1 - life));
  }
}

export class Shockwave {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshBasicMaterial;

  constructor() {
    this.material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), this.material);
    this.mesh.visible = false;
  }

  show(origin: THREE.Vector3, normal: THREE.Vector3, age: number, lifetime: number, radius: number, color: THREE.Color) {
    const life = age / lifetime;
    this.mesh.visible = life < 1;
    if (!this.mesh.visible) return;
    this.mesh.position.copy(origin);
    this.mesh.lookAt(origin.clone().add(normal));
    this.mesh.scale.setScalar(1 + radius * Math.sqrt(life));
    this.material.color.copy(color);
    this.material.opacity = (1 - life) * 0.9;
  }

  hide() {
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export class Flash {
  readonly sprite: THREE.Sprite;
  private readonly material: THREE.SpriteMaterial;

  constructor(texture: THREE.Texture) {
    this.material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.visible = false;
  }

  show(origin: THREE.Vector3, age: number, lifetime: number, size: number, color: THREE.Color) {
    const life = age / lifetime;
    this.sprite.visible = life < 1;
    if (!this.sprite.visible) return;
    this.sprite.position.copy(origin);
    this.sprite.scale.setScalar(size * (0.35 + 0.65 * Math.sqrt(life)));
    this.material.color.copy(color);
    this.material.opacity = (1 - life) * (1 - life);
  }

  hide() {
    this.sprite.visible = false;
  }

  dispose() {
    this.material.dispose();
  }
}

export class GoalBanner {
  readonly sprite: THREE.Sprite;
  private readonly textures: Record<string, THREE.CanvasTexture> = {};
  private readonly material: THREE.SpriteMaterial;

  constructor(colors: Record<string, string>) {
    for (const [key, color] of Object.entries(colors)) this.textures[key] = bannerTexture(color);
    this.material = new THREE.SpriteMaterial({ transparent: true, depthTest: false, fog: false });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.renderOrder = 10;
    this.sprite.visible = false;
  }

  show(key: string, position: THREE.Vector3, age: number, lifetime: number) {
    const life = age / lifetime;
    this.sprite.visible = life < 1;
    if (!this.sprite.visible) return;
    this.material.map = this.textures[key];
    const pop = age < 0.25 ? 0.6 + (age / 0.25) * 0.5 : 1.1 - Math.min(0.1, (age - 0.25) * 0.2);
    this.sprite.position.copy(position);
    this.sprite.scale.set(11 * pop, 3.7 * pop, 1);
    this.material.opacity = life > 0.75 ? (1 - life) / 0.25 : 1;
  }

  hide() {
    this.sprite.visible = false;
  }

  dispose() {
    Object.values(this.textures).forEach(texture => texture.dispose());
    this.material.dispose();
  }
}

function bannerTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(11, 26, 46, 0.85)';
  ctx.beginPath();
  ctx.moveTo(24, 10);
  ctx.lineTo(372, 10);
  ctx.lineTo(360, 118);
  ctx.lineTo(12, 118);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(12, 104, 348, 14);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 76px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BUT !', 192, 60);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildBall(detail: number, standard: boolean, radius: number): THREE.Mesh {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const shell = new THREE.Color(0x24344d);
  const seam = new THREE.Color(0x7ee8ff);
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const center = new THREE.Vector3();
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    center.set(0, 0, 0);
    for (let k = 0; k < 3; k++) center.add(corner.fromBufferAttribute(position, i + k));
    center.normalize();
    const onSeam = axes.some(axis => Math.abs(center.dot(axis)) < 0.1);
    const color = onSeam ? seam : shell;
    for (let k = 0; k < 3; k++) colors.set([color.r, color.g, color.b], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = standard
    ? new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, metalness: 0.2, emissive: 0x0b2236 })
    : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x0b2236 });
  return new THREE.Mesh(geometry, material);
}
