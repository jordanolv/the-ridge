import { gripDrain } from './climber';
import { STAMINA, STEPS_PER_SECOND } from './constants';
import { inputOf, maskOf, type InputRun } from './input-log';
import type { HoldKey } from './keys';
import type { Level } from './level';
import { reachTargets } from './reach';
import { cloneWorld, createWorld, stepWorld, type World } from './world';

const MAX_ACTION_STEPS = 900;

interface Node {
  world: World;
  runs: InputRun[];
  parent: Node | null;
  priority: number;
}

type Outcome = { world: World; runs: InputRun[] };

const restSteps = (stamina: number, regenPerSecond: number) => Math.ceil(((STAMINA.max - 4 - stamina) / regenPerSecond) * STEPS_PER_SECOND);

const settled = (world: World) => world.reachedSummit || world.climber.mode === 'hang' || world.climber.mode === 'stand';

function play(world: World, runs: InputRun[], mask: number, steps: number): void {
  const input = inputOf(mask);
  for (let i = 0; i < steps; i++) stepWorld(world, input);
  const last = runs.at(-1);
  if (last && last.mask === mask && mask === 0) last.steps += steps;
  else runs.push({ mask, steps });
}

/** Frappe une touche puis attend d'être de nouveau accroché ou debout ; null si ça finit en chute. */
function reach(from: World, key: HoldKey): Outcome | null {
  const world = cloneWorld(from);
  const runs: InputRun[] = [];
  play(world, runs, maskOf({ press: key }), 1);
  let guard = 0;
  while (!settled(world) && guard++ < MAX_ACTION_STEPS) {
    if (world.climber.mode === 'caught') return null;
    play(world, runs, 0, 1);
  }
  if (!settled(world) || world.climber.falls > from.climber.falls) return null;
  const { climber } = world;
  if (climber.hold === from.climber.hold && climber.ledge === from.climber.ledge && !world.reachedSummit) return null;
  return { world, runs };
}

function rest(from: World, steps: number): Outcome {
  const world = cloneWorld(from);
  const runs: InputRun[] = [];
  play(world, runs, 0, steps);
  return { world, runs };
}

function actions(world: World): Outcome[] {
  const { climber, level } = world;
  const results: (Outcome | null)[] = reachTargets(level, climber).map(target => reach(world, target.key));
  if (climber.mode === 'hang') {
    const regen = -gripDrain(level, climber, false);
    if (regen > 0 && climber.stamina < 85) results.push(rest(world, restSteps(climber.stamina, regen)));
  } else if (climber.stamina < STAMINA.max - 5) {
    results.push(rest(world, restSteps(climber.stamina, STAMINA.ledgeRegenPerSecond)));
  }
  return results.filter((result): result is Outcome => result !== null && result.runs.length > 0);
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
      if (last && last.mask === 0 && run.mask === 0) last.steps += run.steps;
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
