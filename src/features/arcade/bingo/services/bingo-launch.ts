export interface BingoLaunch {
  messageId: string;
  announceMessageId: string | null;
  originalSlowmode: number;
}

export interface BingoLaunchSteps {
  currentSlowmode(): number;
  postBoard(): Promise<{ id: string }>;
  announce(): Promise<string | null>;
  activate(launch: BingoLaunch): Promise<void>;
  setSlowmode(seconds: number): Promise<void>;
  withdraw(launch: BingoLaunch): Promise<void>;
}

/** Le slowmode n'est levé qu'une fois la partie enregistrée : sa valeur d'origine est alors en base pour être rendue. */
export async function launchBingo(steps: BingoLaunchSteps): Promise<BingoLaunch> {
  const originalSlowmode = steps.currentSlowmode();
  const board = await steps.postBoard();
  const launch: BingoLaunch = { messageId: board.id, announceMessageId: await steps.announce(), originalSlowmode };
  try {
    await steps.activate(launch);
  } catch (error) {
    await steps.withdraw(launch).catch(() => {});
    throw error;
  }
  if (originalSlowmode > 0) await steps.setSlowmode(0).catch(() => {});
  return launch;
}
