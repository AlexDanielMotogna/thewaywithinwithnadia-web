import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RAMP_STEP_MS, createVolumeRamp } from "./volume-ramp";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createVolumeRamp", () => {
  it("moves the volume in small steps, never in one jump", () => {
    const el = { volume: 0 };
    const seen: number[] = [];
    createVolumeRamp().to(el, 1, 200);
    for (let t = 0; t < 200; t += RAMP_STEP_MS) {
      vi.advanceTimersByTime(RAMP_STEP_MS);
      seen.push(el.volume);
    }
    expect(seen.at(-1)).toBe(1);
    const jumps = seen.map((v, i) => v - (seen[i - 1] ?? 0));
    expect(Math.max(...jumps)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("calls done once at the end", () => {
    const el = { volume: 1 };
    const done = vi.fn();
    createVolumeRamp().to(el, 0, 100, done);
    vi.advanceTimersByTime(80);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(done).toHaveBeenCalledTimes(1);
    expect(el.volume).toBe(0);
  });

  it("a new ramp cancels the running one and its done", () => {
    const el = { volume: 1 };
    const done = vi.fn();
    const ramp = createVolumeRamp();
    ramp.to(el, 0, 200, done);
    vi.advanceTimersByTime(100);
    ramp.to(el, 1, 100);
    vi.advanceTimersByTime(300);
    expect(done).not.toHaveBeenCalled();
    expect(el.volume).toBe(1);
  });

  it("applies at once with no duration", () => {
    const el = { volume: 0.2 };
    const done = vi.fn();
    createVolumeRamp().to(el, 0.7, 0, done);
    expect(el.volume).toBe(0.7);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
