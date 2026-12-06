/** Resolve the number of positioned slots for the 15-line KFGQPC edition. */
export function resolveMushafPageLineCount(page: number, maxWordLine: number, linesPerPage: number): number {
  if (!Number.isInteger(page) || page < 1 || page > 604) {
    throw new Error("Invalid Mushaf page number");
  }
  if (linesPerPage !== 15) {
    throw new Error("Mushaf metadata does not describe the required 15-line edition");
  }
  if (!Number.isInteger(maxWordLine) || maxWordLine < 1 || maxWordLine > 15) {
    throw new Error("Invalid positioned line number in Mushaf page");
  }
  return page <= 2 && maxWordLine <= 8 ? 8 : 15;
}
