import type { Metadata } from "next";
import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import {
  enterSessionRoom,
  loadSessionRoom,
  SessionRoom,
} from "@/modules/booking";
import { Container, Section } from "@/ui";

// Private page (Phase 11), reached through the signed link in the booking
// email or, for Nadia, from the booking in the admin. Never indexed.
export async function generateMetadata({
  params,
}: PageProps<"/[locale]/session">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "SessionRoom" });
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

async function RoomContent({
  locale,
  searchParams,
}: {
  locale: "en" | "de";
  searchParams: PageProps<"/[locale]/session">["searchParams"];
}) {
  // Per-request: access depends on the current time and the admin login.
  await connection();
  const { token, booking } = await searchParams;
  const t = await getTranslations({ locale, namespace: "SessionRoom" });

  const entry = await enterSessionRoom({
    token: typeof token === "string" ? token : null,
    bookingParam: typeof booking === "string" ? booking : null,
    headers: await headers(),
  });
  const room = entry.ok
    ? await loadSessionRoom({ ...entry.value, locale })
    : entry;

  if (room.ok) return <SessionRoom room={room.value} locale={locale} />;

  return (
    <p role="alert" className="text-charcoal/80 text-center">
      {room.error === "not_active" ? t("notActive") : t("invalidLink")}{" "}
      {t("contactHint")}{" "}
      <Link href="/contact" className="text-olive underline">
        {t("contactLinkLabel")}
      </Link>
      .
    </p>
  );
}

export default async function SessionRoomPage({
  params,
  searchParams,
}: PageProps<"/[locale]/session">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see src/i18n/request.ts
  setRequestLocale(locale);

  return (
    <main className="flex-1">
      <Section>
        <Container size="narrow">
          <Suspense fallback={null}>
            <RoomContent locale={locale} searchParams={searchParams} />
          </Suspense>
        </Container>
      </Section>
    </main>
  );
}
