import * as THREE from 'three';
import { activeEffects, BALL_RADIUS, motionAt, playbackRate, type CarPose, type MotionEffect, type MotionEffectKind } from '../../../../../../../src/features/arena/modules/rocket-league/engine/motion';
import { ARENA } from '../../../../../../../src/features/arena/modules/rocket-league/engine/physics/constants';
import type { KickoffSide } from '../../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { scoreAt } from '../replay-model';
import { carNumber } from '../stage/car-mesh';
import type { ReplayRenderer, StageInput } from '../stage/renderer';
import { buildRidgeRunner, type RidgeRunner } from './alpine-car';
import { blobShadowTexture, buildBall, emitPowder, Flash, GlowPoints, GoalBanner, Shockwave, softDotTexture, type PowderStyle } from './alpine-fx';
import { ALPINE_TEAM_COLORS, buildPitch } from './alpine-pitch';
import { buildSurroundings, HORIZON } from './alpine-surroundings';
import { CameraRig } from './camera-rig';
import { activeRespawns, demolitions } from './demolitions';
import { hashed, QUALITY_PRESETS, type AlpineQuality } from './quality';
import { cappedPixelRatio, fovForAspect, QualityGovernor } from './viewport';

const SIDES: KickoffSide[] = ['a', 'b'];
const LIFETIME: Record<MotionEffectKind, number> = { goal: 2.4, demo: 1.3, save: 0.8, touch: 0.35 };
const DEMO_FLASH_SECONDS = 0.45;
const RESPAWN_SECONDS = 0.8;
const EMBER = new THREE.Color(0xff8a3d);
const BLAST = new THREE.Color(0xffd7a1);
const TRAIL_STEP = 1 / 40;
const TRAIL_SAMPLES = 22;
const TRAIL_PER_SAMPLE = 2;
const NOZZLE_BACK = 2.9;
const NOZZLE_HEIGHT = 0.8;

export interface AlpineStageInput extends StageInput {
  quality: AlpineQuality;
  onSlow?: () => void;
}

export interface AlpineStageInfo {
  quality: AlpineQuality;
  drawingBuffer: [number, number];
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface AlpineStage extends ReplayRenderer {
  info(): AlpineStageInfo;
}

const toWorld = (target: THREE.Vector3, x: number, y: number, z: number) => target.set(x, z, y);

export function createAlpineStage({ container, prepared, players, view, onLost, onSlow, quality }: AlpineStageInput): AlpineStage {
  const preset = QUALITY_PRESETS[quality];
  const standard = quality === 'haute';
  const renderer = new THREE.WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'block w-full';
  renderer.domElement.dataset.testid = 'kickoff-stage-canvas';
  renderer.domElement.dataset.quality = quality;
  container.appendChild(renderer.domElement);
  const lost = (event: Event) => {
    event.preventDefault();
    onLost?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', lost);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON, 220, 820);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0xf3f6fa, 1.35));
  const sun = new THREE.DirectionalLight(0xfff0da, 1.65);
  sun.position.set(-60, 110, 90);
  scene.add(sun, sun.target);
  if (preset.shadowMap > 0) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(preset.shadowMap, preset.shadowMap);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 55, bottom: -55, near: 20, far: 260 });
    sun.shadow.bias = -0.0015;
  }

  const pitch = buildPitch(preset, standard ? renderer.capabilities.getMaxAnisotropy() : 1, preset.shadowMap > 0);
  const names = { a: players.a.name, b: players.b.name };
  const surroundings = buildSurroundings(preset, names);
  scene.add(pitch.group, surroundings.group);

  const shadowTexture = blobShadowTexture();
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadows: THREE.MeshBasicMaterial[] = [];
  const blob = (length: number, width: number) => {
    const material = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
    shadows.push(material);
    const mesh = new THREE.Mesh(shadowGeometry, material);
    mesh.scale.set(length, 1, width);
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  };

  const cars = {} as Record<KickoffSide, RidgeRunner>;
  const carShadows = {} as Record<KickoffSide, THREE.Mesh>;
  for (const side of SIDES) {
    cars[side] = buildRidgeRunner(players[side].car, ALPINE_TEAM_COLORS[side], carNumber(players[side].id), standard);
    cars[side].setShadowCaster(preset.shadowMap > 0);
    scene.add(cars[side].group);
    carShadows[side] = blob(6.4, 3.8);
  }

  const ball = buildBall(preset.ballDetail, standard, BALL_RADIUS);
  ball.castShadow = preset.shadowMap > 0;
  scene.add(ball);
  const ballShadow = blob(3.8, 3.8);
  const dot = softDotTexture();
  const ballGlowMaterial = new THREE.SpriteMaterial({ map: dot, color: 0x7ee8ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const ballGlow = new THREE.Sprite(ballGlowMaterial);
  ballGlow.scale.setScalar(6.5);
  scene.add(ballGlow);
  const heightLineMaterial = new THREE.MeshBasicMaterial({ color: 0x7ee8ff, transparent: true, opacity: 0.35, depthWrite: false });
  const heightLine = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, 0.5, 0), heightLineMaterial);
  scene.add(heightLine);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x7ee8ff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const marker = new THREE.Mesh(new THREE.RingGeometry(1.6, 2, 32).rotateX(-Math.PI / 2), markerMaterial);
  marker.renderOrder = 1;
  scene.add(marker);

  const helperGeometry = { line: new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, 0.5, 0), ring: new THREE.RingGeometry(2.2, 2.7, 32).rotateX(-Math.PI / 2) };
  const helperMaterials: THREE.MeshBasicMaterial[] = [];
  const heightHelper = (color: THREE.ColorRepresentation) => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    helperMaterials.push(material);
    const line = new THREE.Mesh(helperGeometry.line, material);
    const ring = new THREE.Mesh(helperGeometry.ring, material);
    ring.renderOrder = 1;
    scene.add(line, ring);
    return { line, ring };
  };
  const carHelpers = { a: heightHelper(ALPINE_TEAM_COLORS.a), b: heightHelper(ALPINE_TEAM_COLORS.b) };

  const boost = new GlowPoints(SIDES.length * TRAIL_SAMPLES * TRAIL_PER_SAMPLE, 1.3, dot);
  const powder = new GlowPoints(preset.powder * 2 + 200, 0.9, dot);
  const spray = new GlowPoints(preset.powder * 3, 1.7, dot);
  const waves = [new Shockwave(), new Shockwave(), new Shockwave(), new Shockwave()];
  const flashes = [new Flash(dot), new Flash(dot)];
  const banner = new GoalBanner(ALPINE_TEAM_COLORS);
  scene.add(boost.points, powder.points, spray.points, banner.sprite, ...waves.map(wave => wave.mesh), ...flashes.map(flash => flash.sprite));
  const wrecks = demolitions(prepared.effects, prepared.replay.duration, (side, t) => motionAt(prepared, t).cars[side]);

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 2400);
  const rig = new CameraRig(ARENA);
  const governor = quality === 'haute' && onSlow ? new QualityGovernor() : null;
  let lastRender = 0;
  const size = new THREE.Vector2();

  let shownSize = '';
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height || `${width}x${height}` === shownSize) return;
    shownSize = `${width}x${height}`;
    renderer.setPixelRatio(cappedPixelRatio(width, height, window.devicePixelRatio || 1, preset.maxPixelRatio));
    renderer.setSize(width, height, false);
    renderer.domElement.style.height = `${height}px`;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const teamColors = { a: new THREE.Color(ALPINE_TEAM_COLORS.a), b: new THREE.Color(ALPINE_TEAM_COLORS.b) };
  const iceWhite = new THREE.Color(0xe6fbff);
  const trailColor = new THREE.Color();
  const pastCars = new Map<number, Record<KickoffSide, CarPose>>();
  const pastAt = (step: number) => {
    let cached = pastCars.get(step);
    if (!cached) {
      cached = motionAt(prepared, Math.max(0, step * TRAIL_STEP)).cars;
      pastCars.set(step, cached);
      if (pastCars.size > TRAIL_SAMPLES * 6) pastCars.delete(pastCars.keys().next().value!);
    }
    return cached;
  };

  const ballPosition = new THREE.Vector3();
  const scratch = new THREE.Vector3();
  const upward = new THREE.Vector3(0, 1, 0);
  const alongX = new THREE.Vector3(1, 0, 0);

  const placeCar = (side: KickoffSide, pose: CarPose, t: number) => {
    const mesh = cars[side];
    mesh.group.visible = pose.visible;
    toWorld(mesh.group.position, pose.x, pose.y, pose.z);
    mesh.group.rotation.y = -pose.heading;
    mesh.pivot.rotation.z = pose.pitch;
    mesh.setBoost(pose.visible && pose.boosting, t);
    carShadows[side].visible = pose.visible;
    carShadows[side].position.set(pose.x, 0.04, pose.y);
    carShadows[side].rotation.y = -pose.heading;
    shadows[SIDES.indexOf(side)].opacity = Math.max(0.15, 1 - pose.z / 12);
    const helper = carHelpers[side];
    const airborne = pose.visible && pose.z > 2.5;
    helper.line.visible = airborne;
    helper.ring.visible = airborne;
    if (airborne) {
      helper.line.position.set(pose.x, 0, pose.y);
      helper.line.scale.set(1, pose.z, 1);
      helper.ring.position.set(pose.x, 0.06, pose.y);
    }
  };

  const drawTrails = (t: number) => {
    boost.begin();
    const now = Math.floor(t / TRAIL_STEP);
    for (const side of SIDES) {
      for (let k = 0; k < TRAIL_SAMPLES; k++) {
        const step = now - k;
        const pose = pastAt(step)[side];
        if (!pose.visible || !pose.boosting) continue;
        const fade = 1 - k / TRAIL_SAMPLES;
        trailColor.copy(iceWhite).lerp(teamColors[side], Math.min(1, k / 6));
        for (let p = 0; p < TRAIL_PER_SAMPLE; p++) {
          const jitter = (salt: number) => (hashed(step * TRAIL_PER_SAMPLE + p, salt) - 0.5) * (0.3 + k * 0.06);
          const x = pose.x - Math.cos(pose.heading) * NOZZLE_BACK + jitter(1);
          const y = pose.y - Math.sin(pose.heading) * NOZZLE_BACK + jitter(2);
          boost.add(x, pose.z + NOZZLE_HEIGHT + jitter(3) + k * 0.03, y, trailColor, fade * 0.9);
        }
      }
    }
    boost.end();
  };

  const powderStyle = (effect: MotionEffect): PowderStyle => {
    switch (effect.kind) {
      case 'goal':
        return { color: teamColors[effect.side], count: preset.powder, speed: 30, lift: 1.4, gravity: 7, lifetime: LIFETIME.goal };
      case 'demo':
        return { color: EMBER, count: Math.round(preset.powder / 2), speed: 12, lift: 1, gravity: 9, lifetime: LIFETIME.demo };
      case 'save':
        return { color: teamColors[effect.side], count: 60, speed: 9, lift: 0.6, gravity: 2, lifetime: LIFETIME.save };
      case 'touch':
        return { color: iceWhite, count: 22, speed: 6, lift: 0.5, gravity: 0, lifetime: LIFETIME.touch };
    }
  };

  const drawEffects = (t: number) => {
    const active = activeEffects(prepared, t, LIFETIME);
    powder.begin();
    spray.begin();
    waves.forEach(wave => wave.hide());
    flashes.forEach(flash => flash.hide());
    banner.hide();
    let wave = 0;
    let flash = 0;
    let goal: { side: KickoffSide; age: number } | null = null;
    for (const { effect, age } of active) {
      const origin = toWorld(new THREE.Vector3(), effect.at[0], effect.at[1], effect.at[2]);
      origin.y += effect.kind === 'demo' ? 1.2 : BALL_RADIUS;
      const salt = Math.round(effect.t * 100);
      emitPowder(effect.kind === 'goal' || effect.kind === 'demo' ? spray : powder, origin, age, powderStyle(effect), salt);
      if (effect.kind === 'touch') continue;
      if (effect.kind === 'demo' && flash < flashes.length) flashes[flash++].show(origin, age, DEMO_FLASH_SECONDS, 11, BLAST);
      if (effect.kind === 'goal') {
        goal = { side: effect.side, age };
        const goalX = (effect.side === 'a' ? 1 : -1) * ARENA.halfLength;
        const fountain = { ...powderStyle(effect), count: Math.round(preset.powder / 2), speed: 16, lift: 2.4, gravity: 9 };
        for (const post of [-1, 1]) emitPowder(spray, scratch.set(goalX, ARENA.goalHeight, post * ARENA.goalHalfWidth), age, fountain, salt + post * 7);
        if (wave < waves.length) waves[wave++].show(scratch.set(goalX, ARENA.goalHeight / 2, 0), alongX, age, 1.6, 18, teamColors[effect.side]);
        banner.show(effect.side, scratch.set(goalX - Math.sign(goalX) * 3, ARENA.goalHeight + 5.5, 0), age, LIFETIME.goal);
      } else if (wave < waves.length) {
        waves[wave++].show(scratch.set(origin.x, 0.08, origin.z), upward, age, LIFETIME[effect.kind], effect.kind === 'demo' ? 9 : 5, effect.kind === 'demo' ? EMBER : teamColors[effect.side]);
      }
    }
    for (const respawn of activeRespawns(wrecks, t, RESPAWN_SECONDS)) {
      const color = teamColors[respawn.victim];
      const at = toWorld(scratch, respawn.at[0], respawn.at[1], 0.08);
      if (wave < waves.length) waves[wave++].show(at, upward, respawn.age, RESPAWN_SECONDS, 4.5, color);
      emitPowder(powder, at.setY(0.4), respawn.age, { color, count: 40, speed: 5, lift: 1.6, gravity: 1, lifetime: RESPAWN_SECONDS }, Math.round(respawn.at[0] * 13 + respawn.at[1] * 7));
    }
    powder.end();
    spray.end();
    return goal;
  };

  const watchPace = () => {
    const now = performance.now();
    const delta = now - lastRender;
    lastRender = now;
    if (governor && document.visibilityState === 'visible' && governor.sample(delta)) onSlow?.();
  };

  const disposeScene = () => {
    pitch.dispose();
    surroundings.dispose();
    SIDES.forEach(side => cars[side].dispose());
    shadows.forEach(material => material.dispose());
    shadowGeometry.dispose();
    shadowTexture.dispose();
    ball.geometry.dispose();
    (ball.material as THREE.Material).dispose();
    ballGlowMaterial.dispose();
    ballGlow.geometry.dispose();
    sun.shadow.dispose();
    heightLine.geometry.dispose();
    heightLineMaterial.dispose();
    marker.geometry.dispose();
    markerMaterial.dispose();
    helperGeometry.line.dispose();
    helperGeometry.ring.dispose();
    helperMaterials.forEach(material => material.dispose());
    boost.dispose();
    powder.dispose();
    spray.dispose();
    waves.forEach(item => item.dispose());
    flashes.forEach(item => item.dispose());
    banner.dispose();
    dot.dispose();
  };

  return {
    render(t, dt) {
      watchPace();
      const frame = motionAt(prepared, t);
      toWorld(ballPosition, frame.ball[0], frame.ball[1], frame.ball[2]);
      ballPosition.y += BALL_RADIUS;
      ball.position.copy(ballPosition);
      ball.rotation.set(frame.ball[1] / BALL_RADIUS, 0, -frame.ball[0] / BALL_RADIUS);
      ball.visible = frame.ballVisible;
      ballGlow.visible = frame.ballVisible;
      ballGlow.position.copy(ballPosition);
      ballShadow.visible = frame.ballVisible;
      ballShadow.position.set(ballPosition.x, 0.05, ballPosition.z);
      shadows[SIDES.length].opacity = Math.max(0.15, 1 - frame.ball[2] / 14);
      const airborne = frame.ballVisible && frame.ball[2] > 2.5;
      heightLine.visible = airborne;
      marker.visible = airborne;
      if (airborne) {
        heightLine.position.set(ballPosition.x, 0, ballPosition.z);
        heightLine.scale.set(1, frame.ball[2], 1);
        marker.position.set(ballPosition.x, 0.07, ballPosition.z);
      }
      for (const side of SIDES) placeCar(side, frame.cars[side], t);
      drawTrails(t);
      const goal = drawEffects(t);

      const cheer = goal ? Math.max(0, 1 - goal.age / LIFETIME.goal) : 0;
      pitch.update(t, goal ? { scorer: goal.side, intensity: cheer } : null);
      const slow = Math.min(1, Math.max(0, (1 - playbackRate(prepared, t)) / 0.65));
      const { camera: mode, focus } = view();
      const shot = rig.frame({ ball: frame.ball, ballVisible: frame.ballVisible, cars: SIDES.map(side => frame.cars[side]), goal, slow, mode, focus, focusCar: frame.cars[focus] }, dt);
      camera.position.set(shot.position[0] + Math.sin(t * 53) * shot.shake, shot.position[1] + Math.cos(t * 61) * shot.shake * 0.6, shot.position[2]);
      const fov = mode === 'broadcast' ? fovForAspect(shot.fov, camera.aspect) : shot.fov;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(shot.target[0], shot.target[1], shot.target[2]);
      renderer.getDrawingBufferSize(size);
      surroundings.update(t, cheer, size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
      surroundings.setScore(scoreAt(prepared.replay.events, t));
      renderer.render(scene, camera);
    },
    info() {
      renderer.getDrawingBufferSize(size);
      const { render, memory } = renderer.info;
      return { quality, drawingBuffer: [size.x, size.y], calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures };
    },
    dispose() {
      observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      disposeScene();
      const { geometries, textures } = renderer.info.memory;
      if (import.meta.env.DEV && geometries + textures > 0) console.error(`Replay 3D : ${geometries} géométries et ${textures} textures encore sur le GPU après le démontage`);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
