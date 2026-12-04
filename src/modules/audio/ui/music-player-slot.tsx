import { getSiteSettings, resolveMedia } from "@/modules/content";
import { MusicPlayer } from "@/modules/audio/ui/music-player";

/**
 * Renders the player only when Nadia switched music on in Site Settings AND
 * an audio file is attached (ENGINEERING.md §7.4 feature flag). Otherwise
 * nothing reaches the page — no element, no script work, no download.
 */
export async function MusicPlayerSlot() {
  const settings = await getSiteSettings();
  const track = resolveMedia(settings.music?.track);
  if (!settings.music?.enabled || !track?.url) return null;
  if (!track.mimeType?.startsWith("audio/")) return null;

  return (
    <>
      {/* Room at the end of the page so the fixed control never sits on
          top of the footer's last links. */}
      <div aria-hidden="true" className="bg-ivory-dark h-20 sm:h-24" />
      <MusicPlayer src={track.url} />
    </>
  );
}
