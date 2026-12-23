import { gripDrain } from './climber';
import { STAMINA, STEPS_PER_SECOND } from './constants';
import type { InputRun } from './input-log';
import type { Level } from './level';
import { cloneWorld, createWorld, stepWorld, type World } from './world';

const LEFT = 1;
const RIGHT = 2;
const UP = 4;
const DOWN = 8;
const JUMP = 16;

const REACH_MASKS = [UP, UP | LEFT, UP | RIGHT, LEFT, RIGHT, DOWN | LEFT, DOWN | RIGHT, DOWN];
const DYNO_MASKS = [UP, UP | LEFT, UP | RIGHT, LEFT, RIGHT];
const HOP_MASKS = [0, LEFT, RIGHT];
const WALK_STEPS = 14;
const MAX_ACTION_STEPS = 400;

interface Node {
  world: World;
  runs: InputRun[];
  parent: Node | null;
  priority: number;
}

const restSteps = (stamina: number, regenPerSecond: number) => Math.ceil(((STAMINA.max - 4 - stamina) / regenPerSecond) * STEPS_PER_SECOND);

const settled = (world: World) => world.reachedSummit || world.climber.mode === 'hang' || world.climber.mode === 'stand';

function play(world: World, runs: InputRun[], mask: number, steps: number): void {
  const input = { left: (mask & LEFT) !== 0, right: (mask & RIGHT) !== 0, up: (mask & UP) !== 0, down: (mask & DOWN) !== 0, jump: (mask & JUMP) !== 0 };
  for (let i = 0; i < steps; i++) stepWorld(world, input);
  const last = runs.at(-1);
  if (last && last.mask === mask) last.steps += steps;
  else runs.push({ mask, steps });
}

/** Joue une action jusqu'à se retrouver de nouveau accroché ou debout ; null si elle finit en chute. */
function act(from: World, first: { mask: number; steps: number }, thenMask: number): { world: World; runs: InputRun[] } | null {
  const world = cloneWorld(from);
  const runs: InputRun[] = [];
  play(world, runs, first.mask, first.steps);
  let guard = 0;
  while (!settled(world) && guard++ < MAX_ACTION_STEPS) {
    if (world.climber.mode === 'caught') return null;
    play(world, runs, thenMask, 1);
  }
  if (!settled(world) || world.climber.falls > from.climber.falls) return null;
  return { world, runs };
}

function actions(world: World): { world: World; runs: InputRun[] }[] {
  const { climber, level } = world;
  const results: ({ world: World; runs: InputRun[] } | null)[] = [];
  const hanging = climber.mode === 'hang';

  for (const mask of hanging ? REACH_MASKS : [UP, UP | LEFT, UP | RIGHT]) results.push(act(world, { mask, steps: 1 }, mask));
  if (hanging) {
    for (const mask of DYNO_MASKS) results.push(act(world, { mask: mask | JUMP, steps: 1 }, 0));
    const regen = -gripDrain(level, climber, false);
    if (regen > 0 && climber.stamina < 85) results.push(act(world, { mask: 0, steps: restSteps(climber.stamina, regen) }, 0));
  } else {
    for (const mask of HOP_MASKS) results.push(act(world, { mask: mask | UP | JUMP, steps: 1 }, 0));
    results.push(act(world, { mask: LEFT, steps: WALK_STEPS }, 0), act(world, { mask: RIGHT, steps: WALK_STEPS }, 0));
    if (climber.stamina < STAMINA.max - 5) results.push(act(world, { mask: 0, steps: restSteps(climber.stamina, STAMINA.ledgeRegenPerSecond) }, 0));
  }
  return results.filter((result): result is { world: World; runs: InputRun[] } => result !== null && result.runs.length > 0);
}

function stateKey(world: World): string {
  const { climber } = world;
  const bucket = Math.floor(climber.stamina / 20);
  if (climber.mode === 'stand') return `s${climber.ledge}:${Math.round(climber.x / 12)}:${bucket}`;
  return `h${climber.hold}:${bucket}`;
}

class Heap {
  private items: Node[] = [];
  get size() {
    return this.items.length;
  }
  push(node: Node): void {
    const items = this.items;
    items.push(node);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].priority >= items[i].priority) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop(): Node | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0 && last) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let best = i;
        if (l < items.length && items[l].priority > items[best].priority) best = l;
        if (r < items.length && items[r].priority > items[best].priority) best = r;
        if (best === i) break;
        [items[best], items[i]] = [items[i], items[best]];
        i = best;
      }
    }
    return top;
  }
}

function pathOf(node: Node): InputRun[] {
  const chain: Node[] = [];
  for (let current: Node | null = node; current; current = current.parent) chain.push(current);
  const runs: InputRun[] = [];
  for (const step of chain.reverse()) {
    for (const run of step.runs) {
      const last = runs.at(-1);
      if (last && last.mask === run.mask) last.steps += run.steps;
      else runs.push({ ...run });
    }
  }
  return runs;
}

/**
 * Cherche une suite d'entrées qui mène au sommet, en jouant le vrai moteur : sert à prouver qu'une
 * voie générée se grimpe, et au mode démo de l'aperçu.
 */
export function findAscent(level: Level, maxNodes = 60_000): InputRun[] | null {
  return searchAscent(level, maxNodes).runs;
}

export function searchAscent(level: Level, maxNodes: number): { runs: InputRun[] | null; highest: World; expanded: number } {
  const heap = new Heap();
  const seen = new Set<string>();
  const priority = (world: World) => world.climber.y + world.climber.stamina * 0.4 - world.steps * 0.02;
  const root = createWorld(level);
  heap.push({ world: root, runs: [], parent: null, priority: priority(root) });

  let expanded = 0;
  let highest = root;
  while (heap.size > 0 && expanded++ < maxNodes) {
    const node = heap.pop()!;
    if (node.world.reachedSummit) return { runs: pathOf(node), highest: node.world, expanded };
    if (node.world.climber.y > highest.climber.y) highest = node.world;
    for (const next of actions(node.world)) {
      const key = stateKey(next.world);
      if (!next.world.reachedSummit && seen.has(key)) continue;
      seen.add(key);
      heap.push({ world: next.world, runs: next.runs, parent: node, priority: next.world.reachedSummit ? Infinity : priority(next.world) });
    }
  }
  return { runs: null, highest, expanded };
}
