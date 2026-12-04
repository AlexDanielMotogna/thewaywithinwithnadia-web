import { z } from "zod";

/**
 * The visitor's own music choices, kept between visits (LEGAL.md §5.1:
 * "Music preference" — written only after the visitor touches the player,
 * and nothing else is stored). Whether music is playing is deliberately NOT
 * stored: browsers need a fresh gesture on every visit anyway (§3.2).
 */
export type MusicPreferences = { muted: boolean; volume: number };

export const MUSIC_PREFERENCES_KEY = "twwn:music";

export const DEFAULT_MUSIC_PREFERENCES: MusicPreferences = {
  muted: false,
  volume: 0.5,
};

const preferencesSchema = z.object({
  muted: z.boolean(),
  volume: z.number(),
});

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return DEFAULT_MUSIC_PREFERENCES.volume;
  return Math.min(1, Math.max(0, volume));
}

/** Anything unreadable falls back to the defaults, never throws. */
export function parseMusicPreferences(raw: string | null): MusicPreferences {
  if (raw === null) return DEFAULT_MUSIC_PREFERENCES;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return DEFAULT_MUSIC_PREFERENCES;
  }
  const parsed = preferencesSchema.safeParse(json);
  if (!parsed.success) return DEFAULT_MUSIC_PREFERENCES;
  return { muted: parsed.data.muted, volume: clampVolume(parsed.data.volume) };
}

export function serializeMusicPreferences(prefs: MusicPreferences): string {
  return JSON.stringify({
    muted: prefs.muted,
    volume: clampVolume(prefs.volume),
  });
}
