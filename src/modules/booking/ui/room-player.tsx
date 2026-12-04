"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { cn } from "@/lib/cn";
import { ADJUST_RAMP_MS, createVolumeRamp } from "@/lib/volume-ramp";
import { Button, Icon } from "@/ui";
import {
  positionAt,
  type RoomCommand,
  type RoomPlayback,
  type RoomRole,
} from "@/modules/booking/domain/room-playback";

type Track = { title: string; artist: string | null; url: string };

type Props = {
  bookingId: number;
  token: string;
  role: RoomRole;
  tracks: Track[];
};

const messageSchema = z.object({
  serverNow: z.number(),
  state: z.object({
    trackIndex: z.number().int().min(0),
    playing: z.boolean(),
    positionSec: z.number().min(0),
    changedAt: z.number(),
    version: z.number(),
  }),
});

type Remote = { state: RoomPlayback; clockOffset: number };
type Connection = "connecting" | "live" | "reconnecting";

/** Re-align with the shared position when this far off (seconds). */
const MAX_DRIFT_SEC = 1.5;
const RESYNC_MS = 5_000;
// Pausing or starting mid-wave clicks: always fade around it.
const FADE_IN_MS = 400;
const FADE_OUT_MS = 300;

const ROUND =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-40";

/**
 * Shared session music (Phase 11). Both browsers play the file locally and
 * follow the room state from the server's event stream; a button press is
 * sent to the server, which tells both sides. Volume and mute stay local.
 */
export function RoomPlayer({ bookingId, token, role, tracks }: Props) {
  const t = useTranslations("SessionRoom");
  const volumeId = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const loadedSrc = useRef<string | null>(null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [joined, setJoined] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [ramp] = useState(createVolumeRamp);
  // Read inside async callbacks, where state would be stale.
  const level = useRef({ muted: false, volume: 0.8 });
  const remoteRef = useRef<Remote | null>(null);
  const fadingOut = useRef(false);
  const syncRef = useRef<() => void>(() => undefined);

  const endpoint = `/api/session-room/${String(bookingId)}?token=${encodeURIComponent(token)}`;
  const isHost = role === "host";
  const state = remote?.state ?? null;
  const current = state ? tracks[state.trackIndex] : undefined;

  // Live channel. EventSource reconnects by itself after a drop; the first
  // message after reconnecting is the current state.
  useEffect(() => {
    const source = new EventSource(endpoint);
    source.onopen = () => {
      setConnection("live");
    };
    source.onerror = () => {
      setConnection("reconnecting");
    };
    source.onmessage = (event: MessageEvent<string>) => {
      let data: unknown;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = messageSchema.safeParse(data);
      if (!parsed.success) return;
      setConnection("live");
      setRemote((previous) =>
        previous && previous.state.version > parsed.data.state.version
          ? previous
          : {
              state: parsed.data.state,
              clockOffset: parsed.data.serverNow - Date.now(),
            },
      );
    };
    return () => {
      source.close();
    };
  }, [endpoint]);

  const sync = useCallback(() => {
    const el = audioRef.current;
    if (!el || !joined || !remote) return;
    const track = tracks[remote.state.trackIndex];
    if (!track) return;
    if (loadedSrc.current !== track.url) {
      ramp.stop();
      fadingOut.current = false;
      el.src = track.url;
      loadedSrc.current = track.url;
    }
    const target = positionAt(remote.state, Date.now() + remote.clockOffset);
    const audible = level.current.muted ? 0 : level.current.volume;
    if (remote.state.playing) {
      if (fadingOut.current) {
        // Play pressed again while the pause was still fading: come back.
        fadingOut.current = false;
        ramp.to(el, audible, FADE_IN_MS);
      }
      if (Math.abs(el.currentTime - target) > MAX_DRIFT_SEC) {
        el.currentTime = target;
      }
      if (el.paused) {
        el.volume = 0;
        el.muted = level.current.muted;
        el.play().then(
          () => {
            setBlocked(false);
            if (!remoteRef.current?.state.playing) {
              el.pause();
              return;
            }
            ramp.to(
              el,
              level.current.muted ? 0 : level.current.volume,
              FADE_IN_MS,
            );
          },
          () => {
            setBlocked(true);
          },
        );
      }
    } else if (!el.paused) {
      if (fadingOut.current) return;
      fadingOut.current = true;
      ramp.to(el, 0, FADE_OUT_MS, () => {
        fadingOut.current = false;
        el.pause();
        // Line up with the shared position once it is quiet.
        syncRef.current();
      });
    } else if (Math.abs(el.currentTime - target) > 0.25) {
      el.currentTime = target;
    }
  }, [joined, remote, ramp, tracks]);

  useEffect(() => {
    remoteRef.current = remote;
    syncRef.current = sync;
  }, [remote, sync]);

  useEffect(() => {
    sync();
  }, [sync]);

  // Small drifts add up (tab in background, slow network): re-align.
  useEffect(() => {
    if (!joined || !state?.playing) return;
    const timer = setInterval(sync, RESYNC_MS);
    return () => {
      clearInterval(timer);
    };
  }, [joined, state?.playing, sync]);

  // Mute and volume glide; only a playing element needs the ramp.
  useEffect(() => {
    level.current = { muted, volume };
    const el = audioRef.current;
    if (!el || fadingOut.current) return;
    if (el.paused) {
      el.muted = muted;
      return;
    }
    if (muted) {
      ramp.to(el, 0, ADJUST_RAMP_MS, () => {
        el.muted = true;
      });
    } else {
      if (el.muted) {
        el.volume = 0;
        el.muted = false;
      }
      ramp.to(el, volume, ADJUST_RAMP_MS);
    }
  }, [muted, volume, ramp]);

  useEffect(
    () => () => {
      ramp.stop();
    },
    [ramp],
  );

  const send = useCallback(
    async (command: RoomCommand) => {
      setFailed(false);
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        });
        if (!response.ok) setFailed(true);
      } catch {
        setFailed(true);
      }
    },
    [endpoint],
  );

  if (tracks.length === 0) {
    return <p className="text-charcoal/80">{t("noMusic")}</p>;
  }

  const connectionText =
    connection === "live"
      ? t("live")
      : connection === "reconnecting"
        ? t("reconnecting")
        : t("connecting");

  return (
    <div className="flex flex-col gap-6">
      {/* The element only plays after "Join" (a user gesture). */}
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => {
          if (state) void send({ type: "ended", trackIndex: state.trackIndex });
        }}
        onLoadedMetadata={sync}
      />

      <p
        className="text-charcoal/70 flex items-center gap-2 text-sm"
        aria-live="polite"
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-2 w-2 rounded-full",
            connection === "live" ? "bg-olive-light" : "bg-terracotta-light",
          )}
        />
        {connectionText}
        {state && current ? (
          <>
            <span aria-hidden="true">·</span>
            {state.playing ? t("statePlaying") : t("statePaused")}
          </>
        ) : null}
      </p>

      {!joined ? (
        <div className="flex flex-col items-start gap-2">
          <Button
            size="lg"
            onClick={() => {
              // Start the element inside this click (silently) so the
              // browser allows it to play later when the host presses play.
              // sync() then sets the real position and play/pause state.
              const el = audioRef.current;
              if (el && current) {
                el.src = current.url;
                loadedSrc.current = current.url;
                el.muted = true;
                const restore = () => {
                  el.muted = level.current.muted;
                };
                el.play().then(() => {
                  if (!remote?.state.playing) el.pause();
                  restore();
                }, restore);
              }
              setJoined(true);
            }}
          >
            <Icon name="music" size={18} />
            {t("join")}
          </Button>
          <p className="text-charcoal/70 text-sm">{t("joinHint")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {current ? (
            <p className="text-olive-dark font-serif text-xl">
              {t("nowPlaying", {
                title: current.artist
                  ? `${current.title} — ${current.artist}`
                  : current.title,
              })}
            </p>
          ) : null}

          <div
            role="group"
            aria-label={t("musicTitle")}
            className="flex flex-wrap items-center gap-2"
          >
            {isHost ? (
              <button
                type="button"
                className={cn(ROUND, "text-olive hover:bg-sand")}
                aria-label={t("previous")}
                onClick={() => void send({ type: "previous" })}
              >
                <Icon name="chevronLeft" size={20} />
              </button>
            ) : null}
            <button
              type="button"
              className={cn(
                ROUND,
                "bg-olive text-ivory hover:bg-olive-light h-14 w-14",
              )}
              aria-label={state?.playing ? t("pause") : t("play")}
              disabled={!state}
              onClick={() =>
                void send({ type: state?.playing ? "pause" : "play" })
              }
            >
              <Icon name={state?.playing ? "pause" : "play"} size={22} />
            </button>
            {isHost ? (
              <button
                type="button"
                className={cn(ROUND, "text-olive hover:bg-sand")}
                aria-label={t("next")}
                onClick={() => void send({ type: "next" })}
              >
                <Icon name="chevronRight" size={20} />
              </button>
            ) : null}
            <span className="bg-sand mx-2 h-8 w-px" aria-hidden="true" />
            <button
              type="button"
              className={cn(ROUND, "text-olive hover:bg-sand")}
              aria-pressed={muted}
              aria-label={t("mute")}
              onClick={() => {
                setMuted((value) => !value);
              }}
            >
              <Icon name={muted ? "volumeOff" : "volume"} size={20} />
            </button>
            <label htmlFor={volumeId} className="sr-only">
              {t("volume")}
            </label>
            <input
              id={volumeId}
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(volume * 100)}
              onChange={(event) => {
                setVolume(Number(event.target.value) / 100);
              }}
              className="accent-olive h-11 w-28 cursor-pointer"
            />
          </div>

          {blocked ? (
            <p role="alert" className="text-terracotta text-sm">
              {t("blocked")}
            </p>
          ) : null}
          {failed ? (
            <p role="alert" className="text-terracotta text-sm">
              {t("commandFailed")}
            </p>
          ) : null}

          {isHost ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-olive-dark text-sm font-medium tracking-[0.2em] uppercase">
                {t("playlist")}
              </h3>
              <ol className="border-sand divide-sand divide-y rounded-lg border">
                {tracks.map((track, index) => {
                  const active = state?.trackIndex === index;
                  return (
                    <li key={`${track.url}-${String(index)}`}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        aria-label={t("playTrack", { title: track.title })}
                        onClick={() =>
                          void send({ type: "select", trackIndex: index })
                        }
                        className={cn(
                          "focus-visible:outline-gold flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-2",
                          active
                            ? "bg-sand/60 text-olive-dark font-medium"
                            : "hover:bg-sand/40 text-charcoal",
                        )}
                      >
                        <span className="text-charcoal/50 w-5 text-sm tabular-nums">
                          {index + 1}
                        </span>
                        <span>
                          {track.title}
                          {track.artist ? (
                            <span className="text-charcoal/60">
                              {" "}
                              — {track.artist}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
