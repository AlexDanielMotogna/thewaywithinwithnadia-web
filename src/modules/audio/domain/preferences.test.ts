import { describe, expect, it } from "vitest";
import {
  DEFAULT_MUSIC_PREFERENCES,
  clampVolume,
  parseMusicPreferences,
  serializeMusicPreferences,
} from "./preferences";

describe("parseMusicPreferences", () => {
  it("returns defaults when nothing is stored", () => {
    expect(parseMusicPreferences(null)).toEqual(DEFAULT_MUSIC_PREFERENCES);
  });

  it("returns defaults for invalid JSON or the wrong shape", () => {
    expect(parseMusicPreferences("{oops")).toEqual(DEFAULT_MUSIC_PREFERENCES);
    expect(parseMusicPreferences('{"muted":"yes","volume":1}')).toEqual(
      DEFAULT_MUSIC_PREFERENCES,
    );
    expect(parseMusicPreferences("42")).toEqual(DEFAULT_MUSIC_PREFERENCES);
  });

  it("reads a stored choice and clamps the volume", () => {
    expect(parseMusicPreferences('{"muted":true,"volume":0.2}')).toEqual({
      muted: true,
      volume: 0.2,
    });
    expect(parseMusicPreferences('{"muted":false,"volume":7}')).toEqual({
      muted: false,
      volume: 1,
    });
  });

  it("round-trips through serialize", () => {
    const prefs = { muted: true, volume: 0.35 };
    expect(parseMusicPreferences(serializeMusicPreferences(prefs))).toEqual(
      prefs,
    );
  });
});

describe("clampVolume", () => {
  it("keeps the volume between 0 and 1", () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(0.4)).toBe(0.4);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(DEFAULT_MUSIC_PREFERENCES.volume);
  });
});
