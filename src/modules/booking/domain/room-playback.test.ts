import { describe, expect, it } from "vitest";
import {
  INITIAL_ROOM_PLAYBACK,
  applyRoomCommand,
  positionAt,
  type RoomPlayback,
} from "./room-playback";

const T0 = 1_000_000;

function playing(overrides: Partial<RoomPlayback> = {}): RoomPlayback {
  return {
    trackIndex: 0,
    playing: true,
    positionSec: 10,
    changedAt: T0,
    version: 3,
    ...overrides,
  };
}

describe("positionAt", () => {
  it("advances with time while playing", () => {
    expect(positionAt(playing(), T0 + 5_000)).toBe(15);
  });

  it("stays put while paused", () => {
    expect(positionAt(playing({ playing: false }), T0 + 5_000)).toBe(10);
  });

  it("never goes backwards when clocks disagree", () => {
    expect(positionAt(playing(), T0 - 5_000)).toBe(10);
  });
});

describe("applyRoomCommand", () => {
  const ctx = { trackCount: 3, now: T0 + 4_000 };

  it("pausing freezes the current position", () => {
    const result = applyRoomCommand(
      playing(),
      { type: "pause" },
      {
        ...ctx,
        role: "guest",
      },
    );
    expect(result).toEqual({
      ok: true,
      value: {
        trackIndex: 0,
        playing: false,
        positionSec: 14,
        changedAt: T0 + 4_000,
        version: 4,
      },
    });
  });

  it("playing resumes from the paused position", () => {
    const paused = playing({ playing: false, positionSec: 14 });
    const result = applyRoomCommand(
      paused,
      { type: "play" },
      {
        ...ctx,
        role: "guest",
      },
    );
    expect(result.ok && result.value).toMatchObject({
      playing: true,
      positionSec: 14,
      changedAt: T0 + 4_000,
    });
  });

  it("play while already playing changes nothing", () => {
    const state = playing();
    const result = applyRoomCommand(
      state,
      { type: "play" },
      {
        ...ctx,
        role: "host",
      },
    );
    expect(result).toEqual({ ok: true, value: state });
  });

  it("the guest may play and pause but not choose tracks", () => {
    for (const command of [
      { type: "next" },
      { type: "previous" },
      { type: "select", trackIndex: 1 },
    ] as const) {
      expect(
        applyRoomCommand(playing(), command, { ...ctx, role: "guest" }),
      ).toEqual({ ok: false, error: "forbidden" });
    }
  });

  it("next and previous wrap around the playlist and start from 0", () => {
    const next = applyRoomCommand(
      playing({ trackIndex: 2 }),
      { type: "next" },
      {
        ...ctx,
        role: "host",
      },
    );
    expect(next.ok && next.value).toMatchObject({
      trackIndex: 0,
      positionSec: 0,
      playing: true,
    });
    const previous = applyRoomCommand(
      playing({ trackIndex: 0 }),
      { type: "previous" },
      { ...ctx, role: "host" },
    );
    expect(previous.ok && previous.value).toMatchObject({ trackIndex: 2 });
  });

  it("selecting a track starts it from the beginning", () => {
    const result = applyRoomCommand(
      playing({ playing: false }),
      { type: "select", trackIndex: 1 },
      { ...ctx, role: "host" },
    );
    expect(result.ok && result.value).toMatchObject({
      trackIndex: 1,
      positionSec: 0,
      playing: true,
    });
  });

  it("rejects a track that does not exist", () => {
    expect(
      applyRoomCommand(
        playing(),
        { type: "select", trackIndex: 3 },
        {
          ...ctx,
          role: "host",
        },
      ),
    ).toEqual({ ok: false, error: "invalid" });
  });

  it("a finished track moves everyone on once, even if both report it", () => {
    const first = applyRoomCommand(
      playing({ trackIndex: 1 }),
      {
        type: "ended",
        trackIndex: 1,
      },
      { ...ctx, role: "guest" },
    );
    if (!first.ok) throw new Error("expected ok");
    expect(first.value).toMatchObject({ trackIndex: 2, positionSec: 0 });

    const second = applyRoomCommand(
      first.value,
      {
        type: "ended",
        trackIndex: 1,
      },
      { ...ctx, role: "host" },
    );
    expect(second).toEqual({ ok: true, value: first.value });
  });

  it("ignores an ended report while paused", () => {
    const state = playing({ playing: false });
    expect(
      applyRoomCommand(
        state,
        { type: "ended", trackIndex: 0 },
        {
          ...ctx,
          role: "guest",
        },
      ),
    ).toEqual({ ok: true, value: state });
  });

  it("does nothing without tracks", () => {
    expect(
      applyRoomCommand(
        INITIAL_ROOM_PLAYBACK,
        { type: "play" },
        {
          trackCount: 0,
          now: T0,
          role: "host",
        },
      ),
    ).toEqual({ ok: false, error: "invalid" });
  });
});
