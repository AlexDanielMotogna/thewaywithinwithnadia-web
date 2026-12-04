import {
  DEFAULT_MUSIC_PREFERENCES,
  MUSIC_PREFERENCES_KEY,
  clampVolume,
  parseMusicPreferences,
  serializeMusicPreferences,
  type MusicPreferences,
} from "@/modules/audio/domain/preferences";

/**
 * Background music, held OUTSIDE React (ENGINEERING.md §7.4): one audio
 * element for the whole tab, so playback survives route changes and the
 * locale switch (which remounts the `[locale]` layout). React reads it
 * through `useSyncExternalStore`.
 */

export type MusicStatus = "idle" | "loading" | "playing" | "paused" | "error";

export type MusicState = {
  status: MusicStatus;
  muted: boolean;
  /** 0–1, the level the visitor chose (not the momentary fade level). */
  volume: number;
};

/** The slice of HTMLAudioElement the controller uses — fakeable in tests. */
export interface AudioLike {
  src: string;
  loop: boolean;
  preload: string;
  volume: number;
  muted: boolean;
  play(): Promise<void>;
  pause(): void;
  addEventListener(
    type: "play" | "pause" | "error",
    listener: () => void,
  ): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type MusicController = {
  getSnapshot(): MusicState;
  subscribe(listener: () => void): () => void;
  /** Which track to play. Does not download anything until `play()`. */
  setSource(src: string): void;
  /** Must be called from a user gesture (click/keypress) — LEGAL.md §3.2. */
  play(): void;
  pause(): void;
  toggle(): void;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
};

const FADE_STEP_MS = 50;

export function createMusicController(deps: {
  createAudio: () => AudioLike;
  storage: StorageLike | null;
  fadeInMs?: number;
  fadeOutMs?: number;
}): MusicController {
  const fadeInMs = deps.fadeInMs ?? 2500;
  const fadeOutMs = deps.fadeOutMs ?? 600;
  const prefs = readPreferences(deps.storage);

  let state: MusicState = { status: "idle", ...prefs };
  let audio: AudioLike | null = null;
  let source: string | null = null;
  let fadeTimer: ReturnType<typeof setInterval> | null = null;
  // Bumped by every play/pause so a slow play() promise or a running
  // fade-out never overrides a newer choice.
  let generation = 0;
  const listeners = new Set<() => void>();

  function setState(patch: Partial<MusicState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function persist() {
    const value: MusicPreferences = {
      muted: state.muted,
      volume: state.volume,
    };
    try {
      deps.storage?.setItem(
        MUSIC_PREFERENCES_KEY,
        serializeMusicPreferences(value),
      );
    } catch {
      // Private mode / storage full: the choice still applies this visit.
    }
  }

  function stopFade() {
    if (fadeTimer !== null) clearInterval(fadeTimer);
    fadeTimer = null;
  }

  function fadeTo(
    el: AudioLike,
    target: number,
    ms: number,
    done?: () => void,
  ) {
    stopFade();
    const steps = Math.max(1, Math.round(ms / FADE_STEP_MS));
    if (ms <= 0) {
      el.volume = target;
      done?.();
      return;
    }
    const start = el.volume;
    let step = 0;
    fadeTimer = setInterval(() => {
      step += 1;
      el.volume = clampVolume(start + (target - start) * (step / steps));
      if (step >= steps) {
        stopFade();
        el.volume = target;
        done?.();
      }
    }, FADE_STEP_MS);
  }

  function ensureAudio(): AudioLike | null {
    if (source === null) return null;
    if (audio) return audio;
    const el = deps.createAudio();
    el.loop = true;
    el.preload = "none";
    el.muted = state.muted;
    el.src = source;
    // Keep in sync when something outside our buttons pauses or resumes
    // playback (OS media keys, headphones unplugged, another tab).
    el.addEventListener("pause", () => {
      if (state.status === "playing") {
        stopFade();
        setState({ status: "paused" });
      }
    });
    el.addEventListener("play", () => {
      if (state.status === "paused") {
        stopFade();
        el.volume = state.volume;
        setState({ status: "playing" });
      }
    });
    el.addEventListener("error", () => {
      stopFade();
      setState({ status: "error" });
    });
    audio = el;
    return el;
  }

  function play() {
    const el = ensureAudio();
    if (!el) return;
    generation += 1;
    const current = generation;
    stopFade();
    el.volume = 0;
    el.muted = state.muted;
    setState({ status: "loading" });
    el.play().then(
      () => {
        if (current !== generation) return;
        setState({ status: "playing" });
        fadeTo(el, state.volume, fadeInMs);
      },
      () => {
        if (current !== generation) return;
        setState({ status: "error" });
      },
    );
  }

  function pause() {
    if (!audio) return;
    const el = audio;
    generation += 1;
    const current = generation;
    setState({ status: "paused" });
    fadeTo(el, 0, fadeOutMs, () => {
      if (current === generation) el.pause();
    });
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setSource(src) {
      if (src === source) return;
      source = src;
      if (audio) {
        generation += 1;
        stopFade();
        audio.pause();
        audio.src = src;
        setState({ status: "idle" });
      }
    },
    play,
    pause,
    toggle() {
      if (state.status === "playing" || state.status === "loading") pause();
      else play();
    },
    setMuted(muted) {
      if (audio) audio.muted = muted;
      setState({ muted });
      persist();
    },
    setVolume(volume) {
      const next = clampVolume(volume);
      if (audio && state.status === "playing") {
        stopFade();
        audio.volume = next;
      }
      setState({ volume: next });
      persist();
    },
  };
}

function readPreferences(storage: StorageLike | null): MusicPreferences {
  try {
    return parseMusicPreferences(
      storage?.getItem(MUSIC_PREFERENCES_KEY) ?? null,
    );
  } catch {
    return DEFAULT_MUSIC_PREFERENCES;
  }
}

/** Same object every time — the server never plays anything. */
export const SERVER_MUSIC_STATE: MusicState = {
  status: "idle",
  ...DEFAULT_MUSIC_PREFERENCES,
};

let browserController: MusicController | null = null;

/** The one controller for this browser tab, created on first use. */
export function getMusicController(): MusicController {
  if (browserController) return browserController;
  let storage: StorageLike | null = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  browserController = createMusicController({
    createAudio: () => new Audio(),
    storage,
  });
  return browserController;
}
