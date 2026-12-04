import { describe, expect, it } from "vitest";
import {
  MEETING_LINK_WAIT_MIN,
  confirmationTiming,
} from "@/modules/booking/domain/confirmation-timing";

const bookedAt = new Date("2026-11-20T10:00:00.000Z");
const minutesLater = (min: number) =>
  new Date(bookedAt.getTime() + min * 60_000);

describe("confirmationTiming", () => {
  it("sends an in-person confirmation straight away", () => {
    expect(
      confirmationTiming({
        mode: "in_person",
        hasMeetingUrl: false,
        bookedAt,
        now: bookedAt,
      }),
    ).toBe("send");
  });

  it("sends an online confirmation as soon as the Meet link exists", () => {
    expect(
      confirmationTiming({
        mode: "online",
        hasMeetingUrl: true,
        bookedAt,
        now: bookedAt,
      }),
    ).toBe("send");
  });

  it("waits for the Meet link of an online session at first", () => {
    expect(
      confirmationTiming({
        mode: "online",
        hasMeetingUrl: false,
        bookedAt,
        now: minutesLater(MEETING_LINK_WAIT_MIN - 1),
      }),
    ).toBe("wait_for_meeting_link");
  });

  it("stops waiting once the wait is over, so the client is never left without a confirmation", () => {
    expect(
      confirmationTiming({
        mode: "online",
        hasMeetingUrl: false,
        bookedAt,
        now: minutesLater(MEETING_LINK_WAIT_MIN),
      }),
    ).toBe("send_without_meeting_link");
  });
});
