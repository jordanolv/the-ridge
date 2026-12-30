import { inputOf, maskOf, type InputRun } from './input-log';
import type { HoldKey } from './keys';
import type { Level } from './level';
import { reachTargets } from './reach';
import { spotKey, strandedStates } from './route';
import { cloneWorld, createWorld, stepWorld, type World } from './world';

const MAX_ACTION_STEPS = 900;

interface Node {
  world: World;
  runs: InputRun[];
  parent: Node | null;
  priority: number;
}

type Outcome = { world: World; runs: InputRun[] };

const settled = (world: World) => world.reachedSummit || world.climber.mode === 'hang' || world.climber.mode === 'stand';

function play(world: World, runs: InputRun[], mask: number, steps: number): void {
  const input = inputOf(mask);
  for (let i = 0; i < steps; i++) stepWorld(world, input);
  const last = runs.at(-1);
  if (last && last.mask === mask && mask === 0) last.steps += steps;
  else runs.push({ mask, steps });
}

/** Frappe une touche puis attend d'être de nouveau accroché ou debout. */
function reach(from: World, key: HoldKey): Outcome | null {
  const world = cloneWorld(from);
  const runs: InputRun[] = [];
  play(world, runs, maskOf({ press: key }), 1);
  let guard = 0;
  while (!settled(world) && guard++ < MAX_ACTION_STEPS) play(world, runs, 0, 1);
  if (!settled(world)) return null;
  const { climber } = world;
  if (climber.hold === from.climber.hold && climber.ledge === from.climber.ledge && !world.reachedSummit) return null;
  return { world, runs };
}

function actions(world: World): Outcome[] {
  return reachTargets(world.level, world.climber)
    .map(target => reach(world, target.key))
    .filter((result): result is Outcome => result !== null);
}

const stateKey = (world: World) => spotKey(world.climber);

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
  const priority = (world: World) => world.climber.y - world.steps * 0.02;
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

/**
 * Les états atteignables en jouant le vrai moteur d'où le sommet n'est plus accessible. Trouver une
 * ascension ne suffit pas : une prise sans sortie piège le joueur qui la prend.
 */
export const findStrandedStates = (level: Level) =>
  strandedStates(createWorld(level), stateKey, world => actions(world).map(outcome => outcome.world), world => world.reachedSummit);
