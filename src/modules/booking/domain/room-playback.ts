import type { Result } from "@/lib/result";

/**
 * Shared music of a session room (Phase 11): one state per booking, the
 * same for Nadia and her client. Each browser plays the file itself and
 * follows this state, so a pause by either side pauses both.
 *
 * Positions are anchored in time: `positionSec` is where the track was at
 * `changedAt` (server clock, ms). While playing, the current position is
 * derived from it (`positionAt`), so nobody has to send ticks.
 */
export type RoomPlayback = {
  trackIndex: number;
  playing: boolean;
  positionSec: number;
  changedAt: number;
  /** Increases on every change; clients ignore anything older. */
  version: number;
};

export type RoomRole = "host" | "guest";

export type RoomCommand =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "select"; trackIndex: number }
  /** A browser reached the end of `trackIndex`. Both may report it. */
  | { type: "ended"; trackIndex: number };

export type RoomCommandError = "forbidden" | "invalid";

export const INITIAL_ROOM_PLAYBACK: RoomPlayback = {
  trackIndex: 0,
  playing: false,
  positionSec: 0,
  changedAt: 0,
  version: 0,
};

/** Settled 2026-10-18: both can play/pause; only Nadia picks the track. */
const GUEST_COMMANDS: ReadonlySet<RoomCommand["type"]> = new Set([
  "play",
  "pause",
  "ended",
]);

export function positionAt(state: RoomPlayback, now: number): number {
  if (!state.playing) return state.positionSec;
  return state.positionSec + Math.max(0, now - state.changedAt) / 1000;
}

export function applyRoomCommand(
  state: RoomPlayback,
  command: RoomCommand,
  ctx: { role: RoomRole; trackCount: number; now: number },
): Result<RoomPlayback, RoomCommandError> {
  if (ctx.role === "guest" && !GUEST_COMMANDS.has(command.type)) {
    return { ok: false, error: "forbidden" };
  }
  if (ctx.trackCount === 0) return { ok: false, error: "invalid" };

  const change = (patch: Partial<RoomPlayback>): RoomPlayback => ({
    ...state,
    ...patch,
    changedAt: ctx.now,
    version: state.version + 1,
  });
  const startTrack = (trackIndex: number) =>
    change({ trackIndex, positionSec: 0, playing: true });
  const wrap = (index: number) =>
    ((index % ctx.trackCount) + ctx.trackCount) % ctx.trackCount;

  switch (command.type) {
    case "play":
      if (state.playing) return { ok: true, value: state };
      return { ok: true, value: change({ playing: true }) };
    case "pause":
      if (!state.playing) return { ok: true, value: state };
      return {
        ok: true,
        value: change({
          playing: false,
          positionSec: positionAt(state, ctx.now),
        }),
      };
    case "next":
      return { ok: true, value: startTrack(wrap(state.trackIndex + 1)) };
    case "previous":
      return { ok: true, value: startTrack(wrap(state.trackIndex - 1)) };
    case "select":
      if (
        !Number.isInteger(command.trackIndex) ||
        command.trackIndex < 0 ||
        command.trackIndex >= ctx.trackCount
      ) {
        return { ok: false, error: "invalid" };
      }
      return { ok: true, value: startTrack(command.trackIndex) };
    case "ended":
      // The second report of the same ending, or one from a stale tab.
      if (!state.playing || command.trackIndex !== state.trackIndex) {
        return { ok: true, value: state };
      }
      return { ok: true, value: startTrack(wrap(state.trackIndex + 1)) };
    default: {
      const unhandled: never = command;
      return unhandled;
    }
  }
}
