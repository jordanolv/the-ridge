import * as THREE from 'three';
import { activeEffects, motionAt, playbackRate, type CarPose, type MotionEffectKind } from '../../../../../src/features/kickoff/engine/motion';
import type { KickoffCar, KickoffSide } from '../../../../../src/features/kickoff/kickoff.types';
import { buildArena, TEAM_COLORS } from './arena';
import { buildCar, CAR_PIVOT_HEIGHT, carNumber, type CarMesh } from './car-mesh';
import { blobTexture, Burst, Trail, type BurstStyle } from './effects';
import type { CameraMode, ReplayRenderer, StageInput } from './renderer';

const CAR_SCALE = 1.9;
const BALL_RADIUS = 1.5;
const HEIGHT_SCALE = 0.8;
const TRAIL_SAMPLES = 18;
const TRAIL_STEP = 0.03;
const SIDES: KickoffSide[] = ['a', 'b'];

const LIFETIME: Record<MotionEffectKind, number> = { goal: 2.4, demo: 1.3, save: 0.7, touch: 0.35 };

function ballMesh(): THREE.Mesh {
  const geometry = new THREE.IcosahedronGeometry(BALL_RADIUS, 2).toNonIndexed();
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const light = new THREE.Color(0xe8edf5);
  const dark = new THREE.Color(0x4b5563);
  const center = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    center.set(0, 0, 0);
    for (let k = 0; k < 3; k++) center.add(new THREE.Vector3().fromBufferAttribute(position, i + k));
    center.normalize();
    const panel = Math.abs(Math.sin(center.x * 5.1) + Math.sin(center.y * 5.3) + Math.sin(center.z * 4.7)) < 0.55;
    const color = panel ? dark : light;
    for (let k = 0; k < 3; k++) colors.set([color.r, color.g, color.b], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.35, metalness: 0.1, emissive: 0x1e293b });
  return new THREE.Mesh(geometry, material);
}

const toWorld = (target: THREE.Vector3, x: number, y: number, z: number) => target.set(x, z * HEIGHT_SCALE, y);

export function createStage({ container, prepared, players, view, onLost }: StageInput): ReplayRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'block w-full';
  renderer.domElement.dataset.testid = 'kickoff-stage-canvas';
  container.appendChild(renderer.domElement);
  const lost = (event: Event) => {
    event.preventDefault();
    onLost?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', lost);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b18);
  scene.fog = new THREE.Fog(0x070b18, 140, 280);
  scene.add(new THREE.HemisphereLight(0xd6ecff, 0x101828, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(30, 70, 25);
  scene.add(sun);

  const arena = buildArena();
  scene.add(arena.group);

  const cars = {} as Record<KickoffSide, CarMesh>;
  const trails = {} as Record<KickoffSide, Trail>;
  const shadowTexture = blobTexture();
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
  const shadowGeometry = new THREE.PlaneGeometry(1, 1);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadow = (width: number, length: number) => {
    const mesh = new THREE.Mesh(shadowGeometry, shadowMaterial.clone());
    mesh.scale.set(length, 1, width);
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  };
  const carShadows = {} as Record<KickoffSide, THREE.Mesh>;
  for (const side of SIDES) {
    cars[side] = buildCar(players[side].car, carNumber(players[side].id));
    cars[side].group.scale.setScalar(CAR_SCALE);
    scene.add(cars[side].group);
    trails[side] = new Trail(TRAIL_SAMPLES);
    scene.add(trails[side].points);
    carShadows[side] = shadow(4.2, 6.4);
  }
  const ball = ballMesh();
  scene.add(ball);
  const ballShadow = shadow(3.6, 3.6);

  const bursts = Array.from({ length: 4 }, () => new Burst(220));
  for (const burst of bursts) scene.add(burst.points, burst.shell);

  const camera = new THREE.PerspectiveCamera(52, 16 / 10, 0.5, 600);
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();
  const look = new THREE.Vector3();
  let lastMode: CameraMode | null = null;

  let size = '';
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height || `${width}x${height}` === size) return;
    size = `${width}x${height}`;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 640 ? 1.5 : 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.height = `${height}px`;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const scratch = new THREE.Vector3();
  const ballPosition = new THREE.Vector3();
  const carPositions = { a: new THREE.Vector3(), b: new THREE.Vector3() };

  const placeCar = (side: KickoffSide, pose: CarPose, t: number) => {
    const mesh = cars[side];
    mesh.group.visible = pose.visible;
    toWorld(mesh.group.position, pose.x, pose.y, pose.z);
    mesh.group.position.y += CAR_PIVOT_HEIGHT * CAR_SCALE;
    mesh.group.rotation.y = -pose.heading;
    mesh.pivot.rotation.z = pose.pitch;
    mesh.flame.visible = pose.visible && pose.boosting;
    mesh.flame.scale.set(0.85 + 0.3 * Math.sin(t * 61 + (side === 'a' ? 0 : 2)), 1, 1);
    toWorld(carPositions[side], pose.x, pose.y, pose.z);
    const lift = pose.z * HEIGHT_SCALE;
    carShadows[side].visible = pose.visible;
    carShadows[side].position.set(carPositions[side].x, 0.03, carPositions[side].z);
    carShadows[side].rotation.y = -pose.heading;
    (carShadows[side].material as THREE.MeshBasicMaterial).opacity = Math.max(0.15, 1 - lift / 12);

    const samples: (THREE.Vector3 | null)[] = [];
    for (let i = 1; i <= TRAIL_SAMPLES; i++) {
      const past = motionAt(prepared, Math.max(0, t - i * TRAIL_STEP)).cars[side];
      if (!past.boosting || !past.visible || !pose.visible) {
        samples.push(null);
        continue;
      }
      const back = 1.5 * CAR_SCALE;
      samples.push(toWorld(new THREE.Vector3(), past.x - Math.cos(past.heading) * back, past.y - Math.sin(past.heading) * back, past.z).setY(past.z * HEIGHT_SCALE + 0.6 * CAR_SCALE * 0.5));
    }
    trails[side].set(samples);
  };

  const styleFor = (kind: MotionEffectKind, side: KickoffSide): BurstStyle => {
    const color = players[side].car.primary;
    switch (kind) {
      case 'goal':
        return { color, speed: 16, size: 2.6, gravity: 2.5, lifetime: LIFETIME.goal, shell: 13 };
      case 'demo':
        return { color: 0xff7a1a, speed: 9, size: 1.3, gravity: 4, lifetime: LIFETIME.demo, shell: 5 };
      case 'save':
        return { color: TEAM_COLORS[side], speed: 6, size: 0.9, gravity: 0, lifetime: LIFETIME.save, shell: 4 };
      case 'touch':
        return { color: 0xffffff, speed: 5, size: 0.55, gravity: 0, lifetime: LIFETIME.touch, shell: 0 };
    }
  };

  const direct = (mode: CameraMode, focus: KickoffSide, dt: number, pose: CarPose, slow: number) => {
    const car = carPositions[focus];
    if (mode === 'wide') {
      camera.fov = camera.aspect < 1.4 ? 60 : 50;
      cameraGoal.set(ballPosition.x * 0.55, 40, 66 + ballPosition.z * 0.25);
      lookGoal.set(ballPosition.x * 0.75, 2, ballPosition.z * 0.35);
      if (slow > 0) cameraGoal.lerp(scratch.copy(ballPosition).add(new THREE.Vector3(0, 14, 26)), 0.55 * slow);
    } else if (mode === 'ball') {
      camera.fov = 66;
      scratch.subVectors(car, ballPosition).setY(0);
      if (scratch.lengthSq() < 1) scratch.set(-Math.cos(pose.heading), 0, -Math.sin(pose.heading));
      scratch.normalize();
      cameraGoal.copy(car).addScaledVector(scratch, 11).setY(car.y + 5.5);
      lookGoal.copy(ballPosition);
    } else {
      camera.fov = 66;
      scratch.set(Math.cos(pose.heading), 0, Math.sin(pose.heading));
      cameraGoal.copy(car).addScaledVector(scratch, -11).setY(car.y + 5);
      lookGoal.copy(car).addScaledVector(scratch, 12).setY(car.y + 1.5);
    }
    camera.updateProjectionMatrix();
    const snap = lastMode !== mode || camera.position.distanceTo(cameraGoal) > 45;
    const ease = snap ? 1 : 1 - Math.exp(-dt * 5);
    camera.position.lerp(cameraGoal, ease);
    look.lerp(lookGoal, snap ? 1 : 1 - Math.exp(-dt * 8));
    camera.lookAt(look);
    lastMode = mode;
  };

  return {
    render(t, dt) {
      const frame = motionAt(prepared, t);
      toWorld(ballPosition, frame.ball[0], frame.ball[1], frame.ball[2]);
      ballPosition.y += BALL_RADIUS;
      ball.position.copy(ballPosition);
      ball.rotation.set(frame.ball[1] / BALL_RADIUS, 0, -frame.ball[0] / BALL_RADIUS);
      ball.visible = frame.ballVisible;
      ballShadow.visible = frame.ballVisible;
      ballShadow.position.set(ballPosition.x, 0.03, ballPosition.z);
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 1 - frame.ball[2] / 14);
      for (const side of SIDES) placeCar(side, frame.cars[side], t);

      bursts.forEach(burst => burst.hide());
      activeEffects(prepared, t, LIFETIME)
        .slice(-bursts.length)
        .forEach(({ effect, age }, index) => {
          const origin = toWorld(new THREE.Vector3(), effect.at[0], effect.at[1], effect.at[2]);
          origin.y += effect.kind === 'demo' ? 1.2 : BALL_RADIUS;
          bursts[index].show(origin, age, styleFor(effect.kind, effect.side));
        });

      arena.update(t);
      const { camera: mode, focus } = view();
      direct(mode, focus, dt, frame.cars[focus], (1 - playbackRate(prepared, t)) / 0.65);
      renderer.render(scene, camera);
    },
    dispose() {
      observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      arena.dispose();
      for (const side of SIDES) {
        cars[side].dispose();
        trails[side].dispose();
        (carShadows[side].material as THREE.Material).dispose();
      }
      (ballShadow.material as THREE.Material).dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      shadowTexture.dispose();
      ball.geometry.dispose();
      (ball.material as THREE.Material).dispose();
      bursts.forEach(burst => burst.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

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
