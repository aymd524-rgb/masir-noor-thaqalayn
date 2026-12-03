/** Validate Quran Foundation pagination/snapshot URLs before attaching credentials. */
export function trustedContentUrl(value: string, contentBase: string): string {
  const base = new URL(contentBase);
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  const candidate = hasScheme
    ? new URL(value)
    : new URL(`${contentBase}${value.startsWith("/") ? "" : "/"}${value}`);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(candidate.pathname);
  } catch {
    throw new Error("Quran Foundation returned a malformed content URL");
  }
  const basePath = decodeURIComponent(base.pathname).replace(/\/+$/, "");
  const pathSegments = decodedPath.split(/[\\/]/);
  // Do not send OAuth credentials or client identifiers to hosts/paths
  // supplied by upstream pagination or snapshot metadata.
  if (candidate.protocol !== "https:" || candidate.origin !== base.origin
    || candidate.username !== "" || candidate.password !== ""
    || candidate.hash !== ""
    || !decodedPath.startsWith(`${basePath}/`)
    || decodedPath.includes("\\")
    || pathSegments.some((segment) => segment === "." || segment === "..")) {
    throw new Error("Quran Foundation returned an untrusted content URL");
  }
  return candidate.toString();
}
