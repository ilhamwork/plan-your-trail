/**
 * Sanitizes a post-auth redirect target (`returnTo` / `callbackURL`) to prevent
 * Open Redirect attacks (e.g. `https://evil.com`, `//evil.com`, `/\evil.com`).
 * Only allows internal relative paths starting with a single `/`.
 */
export function sanitizeReturnTo(
  raw: string | null | undefined,
  fallback = "/"
): string {
  if (!raw) return fallback

  const trimmed = raw.trim()
  if (!trimmed.startsWith("/")) return fallback
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback

  // Reject ASCII control characters (CR, LF, tabs, etc.)
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return fallback
  }

  return trimmed
}
