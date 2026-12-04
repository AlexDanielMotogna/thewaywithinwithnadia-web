import { getTranslations } from "next-intl/server";
import { Divider, Eyebrow, Heading, Icon, Text } from "@/ui";
import { formatWhen } from "@/modules/booking/application/booking-emails";
import type { SessionRoomView } from "@/modules/booking/application/session-room";
import { RoomPlayer } from "@/modules/booking/ui/room-player";

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** The session room page body (Phase 11): Nadia's words, video, music. */
export async function SessionRoom({
  room,
  locale,
}: {
  room: SessionRoomView;
  locale: "en" | "de";
}) {
  const t = await getTranslations({ locale, namespace: "SessionRoom" });
  const isHost = room.role === "host";

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <Eyebrow>{isHost ? t("hostBadge") : t("eyebrow")}</Eyebrow>
        <Heading as="h1" size="lg">
          {t("greeting", { name: firstName(room.clientName) })}
        </Heading>
        <Text tone="muted">
          {room.serviceName} ·{" "}
          {t("when", {
            when: formatWhen(new Date(room.startsAt), room.timezone, locale),
            timezone: room.timezone,
            min: room.durationMin,
          })}
        </Text>
        <Divider lotus tone="terracotta" className="w-28" />
        {room.welcome ? (
          <Text className="max-w-prose whitespace-pre-line">
            {room.welcome}
          </Text>
        ) : null}
      </header>

      {room.notes ? (
        <section
          aria-labelledby="room-notes"
          className="bg-ivory-dark border-sand rounded-lg border p-6"
        >
          <Heading as="h2" size="sm" id="room-notes">
            {t("notesTitle")}
          </Heading>
          <Text className="mt-3 whitespace-pre-line">{room.notes}</Text>
        </section>
      ) : null}

      {room.mode === "online" ? (
        <section aria-labelledby="room-video" className="flex flex-col gap-3">
          <Heading as="h2" size="sm" id="room-video">
            {t("videoTitle")}
          </Heading>
          {room.meetingUrl ? (
            <>
              <Text tone="muted">{t("videoBody")}</Text>
              <div>
                <a
                  href={room.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-olive text-ivory hover:bg-olive-light focus-visible:outline-gold inline-flex h-12 items-center gap-2 rounded-full px-8 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <Icon name="laptop" size={18} />
                  {t("videoCta")}
                </a>
              </div>
            </>
          ) : (
            <Text tone="muted">{t("videoLater")}</Text>
          )}
        </section>
      ) : null}

      <section aria-labelledby="room-music" className="flex flex-col gap-3">
        <Heading as="h2" size="sm" id="room-music">
          {t("musicTitle")}
        </Heading>
        <Text tone="muted">
          {isHost ? t("musicIntroHost") : t("musicIntro")}
        </Text>
        <RoomPlayer
          bookingId={room.bookingId}
          token={room.token}
          role={room.role}
          tracks={room.tracks}
        />
      </section>
    </div>
  );
}
