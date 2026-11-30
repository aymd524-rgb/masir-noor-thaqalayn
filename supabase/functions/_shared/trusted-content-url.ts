/** Validate Quran Foundation pagination/snapshot URLs before attaching credentials. */
export function trustedContentUrl(value: string, contentBase: string): string {
  const base = new URL(contentBase);
  const candidate = value.startsWith("https://") || value.startsWith("http://")
    ? new URL(value)
    : new URL(`${contentBase}${value.startsWith("/") ? "" : "/"}${value}`);
  // Do not send OAuth credentials or client identifiers to hosts/paths
  // supplied by upstream pagination or snapshot metadata.
  if (candidate.protocol !== "https:" || candidate.origin !== base.origin
    || candidate.username !== "" || candidate.password !== ""
    || !candidate.pathname.startsWith(`${base.pathname}/`)) {
    throw new Error("Quran Foundation returned an untrusted content URL");
  }
  return candidate.toString();
}
