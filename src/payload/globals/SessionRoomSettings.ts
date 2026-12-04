import type { GlobalConfig } from "payload";

/**
 * Defaults for every session room (Phase 11). Each booking gets a room with
 * this music automatically; a booking can override the playlist.
 */
export const SessionRoomSettings: GlobalConfig = {
  slug: "session-room-settings",
  label: "Session room",
  access: {
    read: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
  },
  fields: [
    {
      name: "defaultPlaylist",
      type: "relationship",
      relationTo: "tracks",
      hasMany: true,
      admin: {
        description:
          "Played in every session room, in this order, unless the booking has its own playlist.",
      },
    },
    {
      name: "welcome",
      type: "textarea",
      localized: true,
      admin: {
        description:
          "Short text every client sees at the top of the session room.",
      },
    },
  ],
};
