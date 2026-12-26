import * as THREE from 'three';
import type { KickoffCar } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { buildCar, CAR_PIVOT_HEIGHT } from './car-mesh';

export interface Turntable {
  setCar(car: KickoffCar): void;
  dispose(): void;
}

export function createTurntable(container: HTMLElement, car: KickoffCar, onLost?: () => void): Turntable {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'block w-full';
  container.appendChild(renderer.domElement);
  const lost = (event: Event) => {
    event.preventDefault();
    onLost?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', lost);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe0f2ff, 0x1e1b4b, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(4, 6, 5);
  scene.add(key);
  let mesh = buildCar(car);
  mesh.group.position.y = CAR_PIVOT_HEIGHT;
  scene.add(mesh.group);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.2, 40), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.12 }));
  disc.rotation.x = -Math.PI / 2;
  scene.add(disc);
  const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.1, 50);
  camera.position.set(4.4, 2.4, 4.4);
  camera.lookAt(0, 0.45, 0);

  const resize = () => {
    const width = container.clientWidth;
    const height = Math.round(width / (16 / 10));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.height = `${height}px`;
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  let handle = 0;
  const spin = (now: number) => {
    mesh.group.rotation.y = now / 2400;
    renderer.render(scene, camera);
    handle = requestAnimationFrame(spin);
  };
  const visibility = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(handle);
    handle = entry?.isIntersecting ? requestAnimationFrame(spin) : 0;
  });
  visibility.observe(container);

  return {
    setCar(next) {
      const rotation = mesh.group.rotation.y;
      scene.remove(mesh.group);
      mesh.dispose();
      mesh = buildCar(next);
      mesh.group.position.y = CAR_PIVOT_HEIGHT;
      mesh.group.rotation.y = rotation;
      scene.add(mesh.group);
    },
    dispose() {
      cancelAnimationFrame(handle);
      observer.disconnect();
      visibility.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      mesh.dispose();
      disc.geometry.dispose();
      (disc.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
