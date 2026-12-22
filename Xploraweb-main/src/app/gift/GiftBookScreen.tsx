import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Download } from 'lucide-react';
import type { BookView } from './giftTypes';
import { GiftShell } from './GiftShell';
import { MemberGate, useMemberData } from './GiftCollectionScreens';

const fmt = (d: string | null) =>
  d ? new Date(d + 'T12:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '';

/** /gift/:collectionId/book — unlocked only after 12/12 (enforced by gift_book()). */
export function GiftBookScreen() {
  const { collectionId = '' } = useParams();
  const [state] = useMemberData<{ book: BookView; urls: Record<string, string> }>(async (api) => {
    const book = await api.book(collectionId);
    const urls = await api.photoUrls(book.entries.flatMap((e) => e.photo_uploads.map((p) => p.path))).catch(() => ({}));
    return { book, urls };
  }, [collectionId]);

  if (state.status === 'error' && state.error.code === 'book_locked') {
    return (
      <GiftShell>
        <div className="gx-wrap" style={{ paddingTop: '18vh', textAlign: 'center' }}>
          <h1 className="gx-display" style={{ fontSize: '1.9rem', margin: 0 }}>Not quite yet</h1>
          <p className="gx-muted">Your memory book unlocks once all twelve adventures have memories saved.</p>
          <Link className="gx-btn gx-btn-primary" to={`/gift/${collectionId}`}>Back to your collection</Link>
        </div>
      </GiftShell>
    );
  }

  return (
    <MemberGate state={state}>
      {({ book, urls }) => <Book book={book} urls={urls} />}
    </MemberGate>
  );
}

function Book({ book, urls }: { book: BookView; urls: Record<string, string> }) {
  const [ready, setReady] = useState(false);
  const [name, place] = book.title.split('•').map((s) => s.trim());

  // Wait for every photo before printing so none are blank in the PDF.
  useEffect(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.gx-book-photos img'));
    Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))).then(() => setReady(true));
  }, []);

  return (
    <GiftShell theme={book.theme} title={`${name} memory book`}>
      <div className="gx-wrap">
        <div className="gx-topbar gx-no-print">
          <Link className="gx-link" to={`/gift/${book.id}`}>← Collection</Link>
          <button type="button" className="gx-btn gx-btn-primary" onClick={() => window.print()} disabled={!ready}>
            <Download size={18} aria-hidden="true" />{ready ? 'Save as PDF' : 'Preparing photos…'}
          </button>
        </div>
        <p className="gx-muted gx-small gx-no-print" style={{ textAlign: 'center' }}>
          Tip: in the print window, choose “Save as PDF” as the destination.
        </p>

        <section className="gx-book-page gx-book-cover">
          <p className="gx-eyebrow">Christmas 2026 · {place}</p>
          <h1 className="gx-display gx-book-title">{name}</h1>
          <p className="gx-display" style={{ fontSize: '1.25rem', fontStyle: 'italic', fontWeight: 400 }}>Postcards to future memories</p>
          <hr className="gx-divider" />
          <ol style={{ listStyle: 'none', padding: 0, columns: 2, textAlign: 'left', maxWidth: '30rem', margin: '1.5rem auto 0' }}>
            {book.entries.map((e) => <li key={e.id} style={{ breakInside: 'avoid', marginBottom: '.3rem' }}>No. {e.number} — {e.title}</li>)}
          </ol>
        </section>

        {book.entries.map((e) => (
          <section key={e.id} className="gx-book-page gx-card" style={{ marginTop: '1.2rem' }}>
            <p className="gx-eyebrow" style={{ margin: 0 }}>No. {e.number} · {e.area}</p>
            <h2 className="gx-display" style={{ fontSize: '1.9rem', margin: '.2rem 0' }}>{e.title}</h2>
            {e.completed_on && <p className="gx-muted" style={{ marginTop: 0 }}>{fmt(e.completed_on)}</p>}
            {e.photo_uploads.length > 0 && (
              <div className="gx-book-photos">
                {e.photo_uploads.map((p, i) => urls[p.path] && <img key={p.path} src={urls[p.path]} alt={`${e.title}, photo ${i + 1}`} />)}
              </div>
            )}
            {e.favorite_memory && <><h3 style={{ marginBottom: '.2rem' }}>Favourite memory</h3><p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{e.favorite_memory}</p></>}
            {e.favorite_discovery && <><h3 style={{ marginBottom: '.2rem' }}>Favourite discovery</h3><p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{e.favorite_discovery}</p></>}
            {e.notes && <><h3 style={{ marginBottom: '.2rem' }}>Notes</h3><p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{e.notes}</p></>}
          </section>
        ))}
        <p className="gx-display" style={{ textAlign: 'center', fontSize: '1.1rem', fontStyle: 'italic', fontWeight: 400, marginTop: '2rem' }}>Explore together. Make memories.</p>
      </div>
    </GiftShell>
  );
}
