/** Validate the sequence watermark shared by every page of one Content Sync run. */
export function resolveSyncUntilSequence(current: number | null, candidate: unknown): number {
  if (!Number.isSafeInteger(candidate) || (candidate as number) < 0) {
    throw new Error("Content Sync response has an invalid sync_until_sequence");
  }
  const next = candidate as number;
  if (current !== null && current !== next) {
    throw new Error("Content Sync pages disagree on sync_until_sequence");
  }
  return next;
}
