// Changing an audio element's volume in one jump (or pausing it mid-wave)
// makes an audible click. Every level change in the site's players goes
// through a short ramp instead.

/** Small enough that each step is inaudible, large enough to stay cheap. */
export const RAMP_STEP_MS = 20;

/** Short ramp for mute and volume changes: feels instant, never clicks. */
export const ADJUST_RAMP_MS = 120;

export interface HasVolume {
  volume: number;
}

export type VolumeRamp = {
  /**
   * Moves `el.volume` to `target` over `ms`, then calls `done`. A new
   * call (or `stop`) cancels the running ramp and its `done`.
   */
  to: (el: HasVolume, target: number, ms: number, done?: () => void) => void;
  stop: () => void;
};

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function createVolumeRamp(): VolumeRamp {
  let timer: ReturnType<typeof setInterval> | null = null;

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function to(el: HasVolume, target: number, ms: number, done?: () => void) {
    stop();
    const end = clamp(target);
    if (ms <= 0) {
      el.volume = end;
      done?.();
      return;
    }
    const steps = Math.max(1, Math.round(ms / RAMP_STEP_MS));
    const start = el.volume;
    let step = 0;
    timer = setInterval(() => {
      step += 1;
      if (step >= steps) {
        stop();
        el.volume = end;
        done?.();
        return;
      }
      el.volume = clamp(start + (end - start) * (step / steps));
    }, RAMP_STEP_MS);
  }

  return { to, stop };
}
