import type { CollectionConfig } from "payload";
import {
  revalidateSiteAfterChange,
  revalidateSiteAfterDelete,
} from "@/payload/hooks/revalidate-site";

export const Media: CollectionConfig = {
  slug: "media",
  hooks: {
    afterChange: [revalidateSiteAfterChange],
    afterDelete: [revalidateSiteAfterDelete],
  },
  access: {
    read: () => true,
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  upload: true,
  fields: [
    {
      name: "alt",
      type: "text",
      required: true,
      localized: true,
    },
  ],
};
