import * as THREE from 'three';

const sprite = (() => {
  let texture: THREE.CanvasTexture | null = null;
  return () => {
    if (texture) return texture;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    texture = new THREE.CanvasTexture(canvas);
    return texture;
  };
})();

export function blobTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,0.6)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function hashed(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export interface BurstStyle {
  color: THREE.ColorRepresentation;
  speed: number;
  size: number;
  gravity: number;
  lifetime: number;
  shell: number;
}

export class Burst {
  readonly points: THREE.Points;
  readonly shell: THREE.Mesh;
  private readonly directions: THREE.Vector3[];
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly shellMaterial: THREE.MeshBasicMaterial;

  constructor(readonly count: number) {
    this.directions = Array.from({ length: count }, (_, index) => {
      const theta = hashed(index, 1) * Math.PI * 2;
      const phi = Math.acos(1 - 2 * hashed(index, 2));
      const strength = 0.45 + 0.55 * hashed(index, 3);
      return new THREE.Vector3(Math.sin(phi) * Math.cos(theta), Math.abs(Math.cos(phi)) * 0.9 + 0.1, Math.sin(phi) * Math.sin(theta)).multiplyScalar(strength);
    });
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.material = new THREE.PointsMaterial({ map: sprite(), size: 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.shellMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true });
    this.shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), this.shellMaterial);
    this.hide();
  }

  hide() {
    this.points.visible = false;
    this.shell.visible = false;
  }

  show(origin: THREE.Vector3, age: number, style: BurstStyle) {
    const progress = Math.min(1, age / style.lifetime);
    const fade = 1 - progress;
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const travel = style.speed * (1 - Math.pow(1 - progress, 2.2)) * style.lifetime;
    this.directions.forEach((direction, index) => {
      position.setXYZ(index, origin.x + direction.x * travel, Math.max(0.1, origin.y + direction.y * travel - style.gravity * age * age), origin.z + direction.z * travel);
    });
    position.needsUpdate = true;
    this.material.color.set(style.color);
    this.material.size = style.size * (0.6 + fade * 0.6);
    this.material.opacity = fade;
    this.points.visible = true;

    this.shell.visible = style.shell > 0;
    this.shell.position.copy(origin);
    this.shell.scale.setScalar(0.5 + style.shell * Math.pow(progress, 0.5));
    this.shellMaterial.color.set(style.color);
    this.shellMaterial.opacity = 0.7 * fade * fade;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.shell.geometry.dispose();
    this.shellMaterial.dispose();
  }
}

export class Trail {
  readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;

  constructor(readonly count: number) {
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.material = new THREE.PointsMaterial({ map: sprite(), size: 1.1, color: 0xff9b3d, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  set(samples: (THREE.Vector3 | null)[]) {
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    samples.forEach((sample, index) => {
      if (sample) position.setXYZ(index, sample.x, sample.y, sample.z);
      else position.setXYZ(index, 0, -50, 0);
    });
    position.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
