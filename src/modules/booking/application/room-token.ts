import type { Result } from "@/lib/result";
import { signToken, verifyToken } from "@/lib/signed-token";

// The client's private link to the session room (Phase 11): names one
// booking, no account needed, and stops working a while after the session
// ends. No `server-only` on purpose: the Tracks collection's access rule
// (loaded by the Payload CLI in plain Node) verifies it too, via pure.ts.
// The secret is Payload's own (`payload.secret`), available in both places.
const PURPOSE = "session-room";

/** The room stays open this long after the session's planned end. */
export const ROOM_GRACE_MIN = 120;

export function roomClosesAt(booking: {
  startsAt: Date;
  durationMin: number;
}): Date {
  return new Date(
    booking.startsAt.getTime() +
      (booking.durationMin + ROOM_GRACE_MIN) * 60_000,
  );
}

export function createRoomToken(
  booking: { id: number; startsAt: Date; durationMin: number },
  secret: string,
): string {
  return signToken({
    data: String(booking.id),
    secret,
    purpose: PURPOSE,
    expiresAt: roomClosesAt(booking),
  });
}

export function readRoomToken(
  token: string,
  secret: string,
  now: Date,
): Result<number, "invalid_link"> {
  const verified = verifyToken({ token, secret, purpose: PURPOSE, now });
  if (!verified.ok) return { ok: false, error: "invalid_link" };
  const id = Number(verified.value);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, error: "invalid_link" };
  }
  return { ok: true, value: id };
}
