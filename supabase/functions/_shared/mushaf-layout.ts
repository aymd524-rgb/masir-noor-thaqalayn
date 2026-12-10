/** Validate the 15-line edition and retain all source line positions, including opening pages. */
export function resolveMushafPageLineCount(page: number, maxWordLine: number, linesPerPage: number): number {
  if (!Number.isInteger(page) || page < 1 || page > 604) {
    throw new Error("Invalid Mushaf page number");
  }
  if (linesPerPage !== 15) {
    throw new Error("Mushaf metadata does not describe the required 15-line edition");
  }
  if (!Number.isInteger(maxWordLine) || maxWordLine < 1 || maxWordLine > linesPerPage) {
    throw new Error("Invalid positioned line number in Mushaf page");
  }
  // Do not infer a shorter page frame from page number or observed word count.
  // The reader can trim genuinely empty edge slots for its opening-page design.
  return linesPerPage;
}

/** Resolve zero-based heading and basmala slots before a surah's first ayah. */
export function resolveSurahMarkerLines(
  page: number,
  surah: number,
  firstLine: number,
): { headerIndex: number | null; basmalaIndex: number | null } {
  if (!Number.isInteger(page) || page < 1 || page > 604) {
    throw new Error("Invalid Mushaf page number");
  }
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    throw new Error("Invalid surah number");
  }
  if (!Number.isInteger(firstLine) || firstLine < 1 || firstLine > 15) {
    throw new Error("Invalid first-ayah line number");
  }

  // Al-Fatihah uses a decorated heading on line one of the opening page.
  // Its basmala is already part of ayah 1, so do not add another one.
  if (page === 1 && surah === 1) {
    return { headerIndex: 0, basmalaIndex: null };
  }

  const needsBasmala = surah !== 1 && surah !== 9;
  const basmalaLine = firstLine - 2;
  const headerLine = needsBasmala ? firstLine - 3 : firstLine - 2;
  return {
    headerIndex: headerLine >= 0 ? headerLine : null,
    basmalaIndex: needsBasmala && basmalaLine >= 0 ? basmalaLine : null,
  };
}

/** Resolve a next-surah marker that fits in the unused tail of the current page. */
export function resolveTrailingSurahMarkerLines(
  linesPerPage: number,
  lastUsedLine: number,
  nextSurah: number,
): { headerIndex: number | null; basmalaIndex: number | null } {
  if (linesPerPage !== 15) {
    throw new Error("Mushaf metadata does not describe the required 15-line edition");
  }
  if (!Number.isInteger(lastUsedLine) || lastUsedLine < 0 || lastUsedLine >= linesPerPage) {
    throw new Error("Invalid last used line number in Mushaf page");
  }
  if (!Number.isInteger(nextSurah) || nextSurah < 2 || nextSurah > 114) {
    throw new Error("Invalid next surah number");
  }

  const free = linesPerPage - 1 - lastUsedLine;
  if (free < 1 || free > 2) {
    return { headerIndex: null, basmalaIndex: null };
  }
  return {
    headerIndex: lastUsedLine + 1,
    basmalaIndex: free > 1 && nextSurah !== 9 ? lastUsedLine + 2 : null,
  };
}
