"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { Icon } from "@/ui";
import {
  SERVER_MUSIC_STATE,
  getMusicController,
  type MusicState,
} from "@/modules/audio/ui/controller";

const subscribe = (listener: () => void) =>
  getMusicController().subscribe(listener);
const getSnapshot = () => getMusicController().getSnapshot();
const getServerSnapshot = () => SERVER_MUSIC_STATE;

function useMusicState(): MusicState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const ROUND_BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";

/**
 * Discreet, persistent music control (Master Doc §14, LEGAL.md §3.2).
 * Nothing plays until the visitor presses "Begin your journey"; after that
 * the same small control offers play/pause, mute and volume on every page.
 */
export function MusicPlayer({ src }: { src: string }) {
  const t = useTranslations("Music");
  const state = useMusicState();
  const volumeId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const moveFocusToToggle = useRef(false);

  useEffect(() => {
    getMusicController().setSource(src);
  }, [src]);

  // The session room plays its own shared music: the site's background
  // track stops there and its control is hidden.
  const inSessionRoom = usePathname() === "/session";
  useEffect(() => {
    if (inSessionRoom) getMusicController().pause();
  }, [inSessionRoom]);

  const started = state.status !== "idle" && state.status !== "error";

  // The invitation button disappears once music starts — hand keyboard
  // focus to its replacement instead of dropping it on <body>.
  useEffect(() => {
    if (started && moveFocusToToggle.current) {
      moveFocusToToggle.current = false;
      toggleRef.current?.focus();
    }
  }, [started]);

  const isPlaying = state.status === "playing" || state.status === "loading";

  const announcement =
    state.status === "playing"
      ? t("announcePlaying")
      : state.status === "paused"
        ? t("announcePaused")
        : state.status === "error"
          ? t("announceError")
          : "";

  if (inSessionRoom) return null;

  return (
    <div className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {started ? (
        <div
          role="group"
          aria-label={t("groupLabel")}
          className="border-sand bg-ivory/95 flex items-center gap-1 rounded-full border p-1 shadow-[0_6px_24px_-12px_rgb(42_38_32/0.35)]"
        >
          <button
            ref={toggleRef}
            type="button"
            onClick={() => {
              getMusicController().toggle();
            }}
            aria-label={isPlaying ? t("pause") : t("play")}
            className={cn(
              ROUND_BUTTON,
              "bg-olive text-ivory hover:bg-olive-light",
            )}
          >
            <Icon name={isPlaying ? "pause" : "play"} size={18} />
          </button>
          <button
            type="button"
            onClick={() => {
              getMusicController().setMuted(!state.muted);
            }}
            aria-pressed={state.muted}
            aria-label={t("mute")}
            className={cn(ROUND_BUTTON, "text-olive hover:bg-sand")}
          >
            <Icon name={state.muted ? "volumeOff" : "volume"} size={20} />
          </button>
          {/* Phones use their hardware buttons (iOS ignores page volume). */}
          <label htmlFor={volumeId} className="sr-only">
            {t("volume")}
          </label>
          <input
            id={volumeId}
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(state.volume * 100)}
            onChange={(event) => {
              getMusicController().setVolume(Number(event.target.value) / 100);
            }}
            className="accent-olive mr-3 hidden h-11 w-24 cursor-pointer sm:block"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            moveFocusToToggle.current = true;
            getMusicController().play();
          }}
          aria-label={
            state.status === "error" ? t("retryLabel") : t("beginLabel")
          }
          className="border-sand bg-ivory/95 text-olive hover:bg-sand duration-fast focus-visible:outline-gold flex min-h-11 items-center gap-2.5 rounded-full border py-1.5 pr-5 pl-1.5 text-sm tracking-wide shadow-[0_6px_24px_-12px_rgb(42_38_32/0.35)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden="true"
            className="bg-olive text-ivory flex h-8 w-8 items-center justify-center rounded-full"
          >
            <Icon name="music" size={16} />
          </span>
          <span aria-hidden="true">
            {state.status === "error" ? t("retryShort") : t("begin")}
          </span>
        </button>
      )}
    </div>
  );
}
