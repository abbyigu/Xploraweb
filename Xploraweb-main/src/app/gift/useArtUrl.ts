import { useEffect, useState } from 'react';
import { getGiftApi } from './giftApi';

/** Resolves a card photo's file name to a URL (null while loading / if none). */
export function useArtUrl(path?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path) getGiftApi().then((api) => alive && setUrl(api.artUrl(path)));
    return () => { alive = false; };
  }, [path]);
  return url;
}
