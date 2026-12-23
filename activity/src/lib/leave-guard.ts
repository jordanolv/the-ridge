/** Reçoit la sortie demandée et décide quand la faire, par exemple après une confirmation. */
export type LeaveGuard = (leave: () => void) => void;

export type GuardLeave = (guard: LeaveGuard) => () => void;

export function createLeaveGuard() {
  let current: LeaveGuard | null = null;
  return {
    set: ((guard: LeaveGuard) => {
      current = guard;
      return () => {
        if (current === guard) current = null;
      };
    }) satisfies GuardLeave,
    leave(leave: () => void): void {
      if (current) current(leave);
      else leave();
    },
  };
}
