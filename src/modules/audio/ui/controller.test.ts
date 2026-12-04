import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MUSIC_PREFERENCES_KEY } from "@/modules/audio/domain/preferences";
import {
  createMusicController,
  type AudioLike,
  type StorageLike,
} from "./controller";

type Listener = () => void;

class FakeAudio implements AudioLike {
  src = "";
  loop = false;
  preload = "auto";
  volume = 1;
  muted = false;
  paused = true;
  playCalls = 0;
  private resolvePlay: (() => void) | null = null;
  private rejectPlay: ((error: Error) => void) | null = null;
  private listeners = new Map<string, Listener[]>();

  play(): Promise<void> {
    this.playCalls += 1;
    return new Promise<void>((resolve, reject) => {
      this.resolvePlay = () => {
        this.paused = false;
        resolve();
      };
      this.rejectPlay = reject;
    });
  }
  pause() {
    this.paused = true;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
  async allowPlay() {
    this.resolvePlay?.();
    await Promise.resolve();
  }
  async blockPlay() {
    this.rejectPlay?.(new Error("NotAllowedError"));
    await Promise.resolve();
  }
}

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

function setup(storage: StorageLike = new MemoryStorage()) {
  const audios: FakeAudio[] = [];
  const controller = createMusicController({
    createAudio: () => {
      const audio = new FakeAudio();
      audios.push(audio);
      return audio;
    },
    storage,
    fadeInMs: 1000,
    fadeOutMs: 200,
  });
  return { controller, audios, storage };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("music controller", () => {
  it("does not create an audio element before the visitor presses play", () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    expect(audios).toHaveLength(0);
    expect(controller.getSnapshot().status).toBe("idle");
  });

  it("does nothing on play without a source", () => {
    const { controller, audios } = setup();
    controller.play();
    expect(audios).toHaveLength(0);
    expect(controller.getSnapshot().status).toBe("idle");
  });

  it("plays in a loop and fades in to the chosen volume", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    expect(audio.loop).toBe(true);
    expect(audio.src).toBe("/track.mp3");
    expect(controller.getSnapshot().status).toBe("loading");

    await audio.allowPlay();
    expect(controller.getSnapshot().status).toBe("playing");
    expect(audio.volume).toBe(0);

    vi.advanceTimersByTime(500);
    expect(audio.volume).toBeCloseTo(0.25);
    vi.advanceTimersByTime(500);
    expect(audio.volume).toBe(0.5);
  });

  it("fades out, then pauses", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    await audio.allowPlay();
    vi.advanceTimersByTime(1000);

    controller.pause();
    expect(controller.getSnapshot().status).toBe("paused");
    expect(audio.paused).toBe(false);
    vi.advanceTimersByTime(200);
    expect(audio.paused).toBe(true);
    expect(audio.volume).toBe(0);
  });

  it("keeps one audio element across repeated play/pause", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.toggle();
    await audios[0]?.allowPlay();
    controller.toggle();
    controller.toggle();
    expect(audios).toHaveLength(1);
    expect(audios[0]?.playCalls).toBe(2);
  });

  it("a pause during a pending play wins", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    controller.pause();
    await audios[0]?.allowPlay();
    expect(controller.getSnapshot().status).toBe("paused");
  });

  it("a new play cancels a fade-out in progress", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    await audio.allowPlay();
    controller.pause();
    controller.play();
    vi.advanceTimersByTime(300);
    expect(audio.paused).toBe(false);
  });

  it("reports an error when the browser refuses to play", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    await audios[0]?.blockPlay();
    expect(controller.getSnapshot().status).toBe("error");
  });

  it("follows pauses and resumes from outside (media keys)", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    await audio.allowPlay();
    audio.emit("pause");
    expect(controller.getSnapshot().status).toBe("paused");
    audio.emit("play");
    expect(controller.getSnapshot().status).toBe("playing");
    expect(audio.volume).toBe(0.5);
  });

  it("fades out before muting and back in after unmuting", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    await audio.allowPlay();
    vi.advanceTimersByTime(1000);

    controller.setMuted(true);
    expect(audio.muted).toBe(false);
    vi.advanceTimersByTime(60);
    expect(audio.volume).toBeGreaterThan(0);
    expect(audio.volume).toBeLessThan(0.5);
    vi.advanceTimersByTime(60);
    expect(audio.volume).toBe(0);
    expect(audio.muted).toBe(true);

    controller.setMuted(false);
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBe(0);
    vi.advanceTimersByTime(120);
    expect(audio.volume).toBe(0.5);
  });

  it("glides to a new volume instead of jumping", async () => {
    const { controller, audios } = setup();
    controller.setSource("/track.mp3");
    controller.play();
    const audio = audios[0];
    if (!audio) throw new Error("no audio");
    await audio.allowPlay();
    vi.advanceTimersByTime(1000);

    controller.setVolume(1);
    expect(audio.volume).toBe(0.5);
    vi.advanceTimersByTime(60);
    expect(audio.volume).toBeCloseTo(0.75);
    vi.advanceTimersByTime(60);
    expect(audio.volume).toBe(1);
  });

  it("stores mute and volume only when the visitor changes them", () => {
    const storage = new MemoryStorage();
    const { controller } = setup(storage);
    expect(storage.data.size).toBe(0);

    controller.setMuted(true);
    controller.setVolume(0.8);
    expect(JSON.parse(storage.getItem(MUSIC_PREFERENCES_KEY) ?? "")).toEqual({
      muted: true,
      volume: 0.8,
    });
  });

  it("starts with the stored preferences and applies mute to the element", async () => {
    const storage = new MemoryStorage();
    storage.setItem(MUSIC_PREFERENCES_KEY, '{"muted":true,"volume":0.3}');
    const { controller, audios } = setup(storage);
    expect(controller.getSnapshot()).toMatchObject({
      muted: true,
      volume: 0.3,
    });

    controller.setSource("/track.mp3");
    controller.play();
    await audios[0]?.allowPlay();
    expect(audios[0]?.muted).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(audios[0]?.volume).toBe(0.3);
  });

  it("survives a storage that throws", () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const { controller } = setup(storage);
    expect(() => {
      controller.setMuted(true);
    }).not.toThrow();
    expect(controller.getSnapshot().muted).toBe(true);
  });

  it("switching the track stops playback and returns to idle", async () => {
    const { controller, audios } = setup();
    controller.setSource("/a.mp3");
    controller.play();
    await audios[0]?.allowPlay();
    controller.setSource("/b.mp3");
    expect(audios[0]?.src).toBe("/b.mp3");
    expect(audios[0]?.paused).toBe(true);
    expect(controller.getSnapshot().status).toBe("idle");
  });

  it("notifies subscribers and stops after unsubscribe", () => {
    const { controller } = setup();
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.setMuted(true);
    unsubscribe();
    controller.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
