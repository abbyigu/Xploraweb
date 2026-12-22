import { useLocation, useParams, Link } from 'react-router';
import type { BookView } from './giftTypes';
import { GiftShell } from './GiftShell';
import { MemberGate, useMemberData } from './GiftCollectionScreens';
import { BookBuilder, measureImage } from './book/BookBuilder';
import { parseDesign, type BookDesign } from './book/spec';

interface Loaded { book: BookView; design: BookDesign; urls: Record<string, string>; dims: Record<string, { w: number; h: number }>; canSave: boolean }

/** /gift/:collectionId/book — the memory book designer. Unlocked only after 12/12
 * (enforced in the database). `?as=admin` opens a read-only view for the admin,
 * which the database allows only while the couple has shared their memories. */
export function GiftBookScreen() {
  const { collectionId = '' } = useParams();
  const admin = new URLSearchParams(useLocation().search).get('as') === 'admin';
  const [state] = useMemberData<Loaded>(async (api) => {
    const book = admin ? await api.adminBook(collectionId) : await api.book(collectionId);
    let design = parseDesign(null); let canSave = !admin;
    try {
      const saved = await api.getBookDesign(collectionId);
      if (saved) design = parseDesign(saved.design);
    } catch { canSave = false; } // the design table isn't installed yet, or a network blip
    const paths = book.entries.flatMap((e) => e.photo_uploads.map((p) => p.path));
    const urls = await api.photoUrls(paths).catch(() => ({} as Record<string, string>));
    // Older photos don't carry their pixel size: measure them from the web copy.
    const dims: Record<string, { w: number; h: number }> = {};
    await Promise.all(book.entries.flatMap((e) => e.photo_uploads).filter((p) => !p.w || !p.h).map(async (p) => {
      const d = urls[p.path] ? await measureImage(urls[p.path]) : null;
      if (d) dims[p.path] = d;
    }));
    return { book, design, urls, dims, canSave };
  }, [collectionId, admin]);

  if (state.status === 'error' && (state.error.code === 'book_locked' || state.error.code === 'not_shared')) {
    const locked = state.error.code === 'book_locked';
    return (
      <GiftShell>
        <div className="gx-wrap" style={{ paddingTop: '18vh', textAlign: 'center' }}>
          <h1 className="gx-greeting" style={{ fontSize: '2.6rem', margin: 0, fontWeight: 400 }}>{locked ? 'Not quite yet' : 'Not shared'}</h1>
          <p className="gx-muted">{locked ? 'Your memory book unlocks once all twelve adventures have memories saved.' : 'This couple hasn’t chosen to share their memories for the book.'}</p>
          <Link className="gx-btn gx-btn-primary" to={admin ? '/gift' : `/gift/${collectionId}`}>Back</Link>
        </div>
      </GiftShell>
    );
  }

  return (
    <MemberGate state={state}>
      {({ book, design, urls, dims, canSave }) => (
        <>
          <GiftShellMeta title={`${book.title.split('•')[0].trim()} memory book`} />
          <BookBuilder key={collectionId} collectionId={collectionId} book={book} design={design} urls={urls} dims={dims}
            readOnly={admin} canSave={canSave} theme={book.theme} />
        </>
      )}
    </MemberGate>
  );
}

import { Helmet } from 'react-helmet-async';
function GiftShellMeta({ title }: { title: string }) {
  return <Helmet><title>{title}</title><meta name="robots" content="noindex, nofollow, noarchive" /><meta name="referrer" content="strict-origin" /></Helmet>;
}
