/**
 * Public-repository placeholder only.
 * Quran Foundation Quran text and raw API responses must not be committed or distributed
 * as source/data artifacts. The app must load licensed content through an approved,
 * server-side Content Sync integration and display it only in the reader experience.
 */
import type { SourceVerse } from "../layout";

export const QPC_HAFS_SNAPSHOT: {
  meta: Record<string, string | number>;
  basmala: string[];
  pages: Record<string, SourceVerse[]>;
} = {
  meta: {
    source: "Quran Foundation Content Sync — pending approved integration",
    status: "no text bundled in public repository",
  },
  basmala: [],
  pages: {},
};
