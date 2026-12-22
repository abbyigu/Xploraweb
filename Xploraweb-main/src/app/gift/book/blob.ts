// Reads a URL (https, blob: or data:) into bytes/Blob. data: URLs are decoded
// directly because some sandboxed pages don't allow fetch() on them.
export async function getBlob(url: string): Promise<Blob> {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    const head = url.slice(5, comma); const mime = head.split(';')[0] || 'application/octet-stream';
    const body = url.slice(comma + 1);
    if (head.includes(';base64')) {
      const bin = atob(body); const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  return r.blob();
}
export async function getBytes(url: string): Promise<Uint8Array> {
  return new Uint8Array(await (await getBlob(url)).arrayBuffer());
}
