import { describe, expect, it } from "vitest";
import { MEETING_LINK_WAIT_MIN } from "@/modules/booking/pure";
import { sideEffectRetries } from "@/payload/jobs/retry-policy";

describe("sideEffectRetries", () => {
  it("keeps retrying past the Meet-link wait, so the fallback confirmation still goes out", () => {
    // Retries come after 1, 2, 4, 8, 16 min: the last one runs at the sum.
    const { attempts, backoff } = sideEffectRetries;
    const lastRetryMs = Array.from(
      { length: attempts },
      (_, n) => backoff.delay * 2 ** n,
    ).reduce((sum, delay) => sum + delay, 0);

    expect(lastRetryMs).toBeGreaterThan(MEETING_LINK_WAIT_MIN * 60_000);
  });
});
