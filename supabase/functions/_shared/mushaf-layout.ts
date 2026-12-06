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
