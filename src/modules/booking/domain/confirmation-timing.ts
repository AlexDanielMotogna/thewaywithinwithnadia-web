/**
 * How long an online booking's confirmation waits for its Google Meet link.
 * The side-effect job retries after 1, 2, 4, 8 and 16 min (retry-policy.ts),
 * so with 10 min the fallback goes out on the retry at ~15 min, and there
 * are retries left after it. A test keeps the two in step.
 */
export const MEETING_LINK_WAIT_MIN = 10;

export type ConfirmationTiming =
  "send" | "wait_for_meeting_link" | "send_without_meeting_link";

/**
 * When the client's confirmation email may go out. An online session's
 * confirmation should carry the video link, so it waits while Google
 * creates the Meet (or is briefly down). The wait is bounded: after it the
 * confirmation goes out without the link, and Nadia is told to send it.
 */
export function confirmationTiming(input: {
  mode: "online" | "in_person";
  hasMeetingUrl: boolean;
  bookedAt: Date;
  now: Date;
}): ConfirmationTiming {
  if (input.mode !== "online" || input.hasMeetingUrl) return "send";
  const waitedMs = input.now.getTime() - input.bookedAt.getTime();
  return waitedMs < MEETING_LINK_WAIT_MIN * 60_000
    ? "wait_for_meeting_link"
    : "send_without_meeting_link";
}
