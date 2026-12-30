const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Regroupe les déclenchements rapprochés en une seule exécution, `delayMs` après le premier.
 * La fenêtre n'est pas relancée à chaque appel : un flot continu ne repousse pas l'exécution indéfiniment.
 */
export class DebouncedTask {
  private pending: Promise<void> | null = null;

  constructor(
    private readonly task: () => Promise<void>,
    private readonly delayMs: number,
    private readonly onError: (error: unknown) => void,
    private readonly sleep: (ms: number) => Promise<void> = defaultSleep,
  ) {}

  trigger(): Promise<void> {
    this.pending ??= this.sleep(this.delayMs)
      .then(() => {
        this.pending = null;
        return this.task();
      })
      .catch(this.onError);
    return this.pending;
  }
}
