export type Stepwise<T> = Generator<void, T, undefined>;

export function runToEnd<T>(work: Stepwise<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

const breathe = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export async function runYielding<T>(work: Stepwise<T>): Promise<T> {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    await breathe();
  }
}
