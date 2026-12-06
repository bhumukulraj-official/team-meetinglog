export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

let activeClock: Clock = systemClock;

export function getClock(): Clock {
  return activeClock;
}

export function setClockForTests(clock: Clock | null): void {
  activeClock = clock ?? systemClock;
}
