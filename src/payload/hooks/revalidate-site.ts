import { revalidatePath } from "next/cache";

/**
 * The public site reads CMS data through `"use cache"` loaders, so an
 * admin save would otherwise only show up once `cacheLife` expires.
 * Purging the whole layout also clears every `"use cache"` entry rendered
 * under it (pages, services, settings, booking page). The site is small,
 * so a full purge on each edit is cheaper than tracking tags per document.
 *
 * Outside a Next.js request (seed scripts via `payload run`) there is no
 * cache to purge and `revalidatePath` throws — that case is ignored.
 */
function purgeSiteCache(): void {
  try {
    revalidatePath("/", "layout");
  } catch {
    // Not running inside Next.js — nothing cached to purge.
  }
}

export const revalidateSiteAfterChange = <T>({ doc }: { doc: T }): T => {
  purgeSiteCache();
  return doc;
};

export const revalidateSiteAfterDelete = <T>({ doc }: { doc: T }): T => {
  purgeSiteCache();
  return doc;
};
