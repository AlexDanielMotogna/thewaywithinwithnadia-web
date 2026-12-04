import type { Result } from "@/lib/result";

export type StartTimeError = "in_the_past" | "invalid";

/**
 * A booking can only be created at, or moved to, a time that has not
 * passed yet. An unchanged start time is always fine: a past booking must
 * stay editable (status, notes) after the session took place.
 */
export function checkStartTime(input: {
  startsAt: Date;
  previous: Date | null;
  now: Date;
}): Result<undefined, StartTimeError> {
  const { startsAt, previous, now } = input;
  if (Number.isNaN(startsAt.getTime())) return { ok: false, error: "invalid" };
  if (previous?.getTime() === startsAt.getTime()) {
    return { ok: true, value: undefined };
  }
  if (startsAt.getTime() < now.getTime()) {
    return { ok: false, error: "in_the_past" };
  }
  return { ok: true, value: undefined };
}
