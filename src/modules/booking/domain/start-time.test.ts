import { describe, expect, it } from "vitest";
import { checkStartTime } from "./start-time";

const NOW = new Date("2026-12-04T15:00:00Z");

describe("checkStartTime", () => {
  it("accepts a time in the future", () => {
    expect(
      checkStartTime({
        startsAt: new Date("2026-12-04T15:15:00Z"),
        previous: null,
        now: NOW,
      }),
    ).toEqual({ ok: true, value: undefined });
  });

  it("rejects a new booking in the past", () => {
    expect(
      checkStartTime({
        startsAt: new Date("2026-12-04T14:59:00Z"),
        previous: null,
        now: NOW,
      }),
    ).toEqual({ ok: false, error: "in_the_past" });
  });

  it("rejects moving a booking to a time in the past", () => {
    expect(
      checkStartTime({
        startsAt: new Date("2026-12-03T10:00:00Z"),
        previous: new Date("2026-12-10T10:00:00Z"),
        now: NOW,
      }),
    ).toEqual({ ok: false, error: "in_the_past" });
  });

  it("leaves an unchanged past time alone, so a past booking stays editable", () => {
    const past = new Date("2026-11-23T11:30:00Z");
    expect(
      checkStartTime({
        startsAt: new Date(past),
        previous: past,
        now: NOW,
      }),
    ).toEqual({ ok: true, value: undefined });
  });

  it("rejects an invalid date", () => {
    expect(
      checkStartTime({
        startsAt: new Date("not a date"),
        previous: null,
        now: NOW,
      }),
    ).toEqual({ ok: false, error: "invalid" });
  });
});
