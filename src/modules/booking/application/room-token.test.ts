import { describe, expect, it } from "vitest";
import { createRoomToken, readRoomToken, roomClosesAt } from "./room-token";

const booking = {
  id: 42,
  startsAt: new Date("2026-12-10T09:00:00Z"),
  durationMin: 60,
};

describe("room token", () => {
  it("names the booking until two hours after the session ends", () => {
    const token = createRoomToken(booking, "secret");
    expect(roomClosesAt(booking).toISOString()).toBe(
      "2026-12-10T12:00:00.000Z",
    );
    expect(
      readRoomToken(token, "secret", new Date("2026-12-10T11:59:00Z")),
    ).toEqual({ ok: true, value: 42 });
    expect(
      readRoomToken(token, "secret", new Date("2026-12-10T12:01:00Z")),
    ).toEqual({ ok: false, error: "invalid_link" });
  });

  it("rejects another secret or a tampered token", () => {
    const token = createRoomToken(booking, "secret");
    const now = new Date("2026-12-10T09:00:00Z");
    expect(readRoomToken(token, "other", now).ok).toBe(false);
    expect(readRoomToken(`x${token}`, "secret", now).ok).toBe(false);
    expect(readRoomToken("", "secret", now).ok).toBe(false);
  });
});
