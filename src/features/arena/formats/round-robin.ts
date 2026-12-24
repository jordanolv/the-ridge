export type Pairing = [number, number];

export function roundRobin(count: number, legs: 1 | 2): Pairing[][] {
  if (count < 2) return [];
  const size = count % 2 === 0 ? count : count + 1;
  let order = Array.from({ length: size }, (_, index) => index);
  const firstLeg: Pairing[][] = [];
  for (let round = 0; round < size - 1; round++) {
    const pairs: Pairing[] = [];
    for (let index = 0; index < size / 2; index++) {
      const home = order[index];
      const away = order[size - 1 - index];
      if (home >= count || away >= count) continue;
      pairs.push(index === 0 && round % 2 === 1 ? [away, home] : [home, away]);
    }
    firstLeg.push(pairs);
    order = [order[0], order[size - 1], ...order.slice(1, size - 1)];
  }
  if (legs === 1) return firstLeg;
  return [...firstLeg, ...firstLeg.map(pairs => pairs.map(([home, away]): Pairing => [away, home]))];
}

export function roundRobinRounds(count: number, legs: 1 | 2): number {
  if (count < 2) return 0;
  return (count % 2 === 0 ? count - 1 : count) * legs;
}

export function snakeGroups<T>(seeded: readonly T[], groups: number): T[][] {
  const result: T[][] = Array.from({ length: groups }, () => []);
  seeded.forEach((item, index) => {
    const lap = Math.floor(index / groups);
    const position = index % groups;
    result[lap % 2 === 0 ? position : groups - 1 - position].push(item);
  });
  return result;
}
