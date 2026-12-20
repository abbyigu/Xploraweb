/** Paths that belong to the Christmas 2026 gift (kept tiny so App.tsx can
 * import it without loading any gift code). */
export function isGiftPath(pathname: string) {
  return pathname === '/gift' || pathname.startsWith('/gift/') || pathname.startsWith('/g/');
}

/** Strips private tokens / collection ids before a URL reaches analytics. */
export function redactGiftUrl(url: string) {
  return url
    .replace(/\/g\/[^/?#]+/, '/g/:token')
    .replace(/\/gift\/join\/[^/?#]+/, '/gift/join/:invite')
    .replace(/\/gift\/(?!join\/)[0-9a-f-]{36}/i, '/gift/:collection');
}
