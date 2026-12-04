import type { Access, CollectionConfig } from "payload";
import { readRoomToken } from "@/modules/booking/pure";

/**
 * Nadia's music library for the session rooms (Phase 11). Unlike Media,
 * the files are NOT public: they are served to logged-in admins, and to
 * a client only together with a valid room link (`?room=<token>`), which
 * expires after the session. Licence of real tracks → PENDING.md #24.
 */
const adminOrRoomGuest: Access = ({ req }) => {
  if (req.user) return true;
  const token = req.searchParams.get("room");
  if (!token) return false;
  return readRoomToken(token, req.payload.secret, new Date()).ok;
};

export const Tracks: CollectionConfig = {
  slug: "tracks",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "artist", "filename"],
    description:
      "Music for the session rooms. Only upload tracks you are allowed to play to clients.",
  },
  access: {
    read: adminOrRoomGuest,
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  upload: { mimeTypes: ["audio/*"] },
  fields: [
    { name: "title", type: "text", required: true },
    { name: "artist", type: "text" },
    {
      name: "source",
      type: "textarea",
      admin: {
        description:
          "Where the track comes from and its licence (LEGAL.md §9). Not shown to clients.",
      },
    },
  ],
};
