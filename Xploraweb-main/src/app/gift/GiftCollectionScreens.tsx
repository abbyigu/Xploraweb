import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { Lock, BookHeart, Leaf, Check } from 'lucide-react';
import { getGiftApi, type GiftApi } from './giftApi';
import { GiftError, type CollectionTile, type CollectionView, type GiftTheme, type RevealResult } from './giftTypes';
import { SealMark, GiftBrand, GiftLoading, GiftMessage, GiftShell } from './GiftShell';
import { AdventureView } from './AdventureView';
import { useArtUrl } from './useArtUrl';

type Load<T> = { status: 'loading' } | { status: 'ok'; data: T } | { status: 'error'; error: GiftError } | { status: 'signin' };

/** Loads member-only data; sends signed-out visitors to /gift?next=… */
export function useMemberData<T>(fetcher: (api: GiftApi) => Promise<T>, deps: unknown[]): [Load<T>, () => void] {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      const api = await getGiftApi();
      if (!(await api.currentUserId())) { alive && setState({ status: 'signin' }); return; }
      try { const data = await fetcher(api); alive && setState({ status: 'ok', data }); }
      catch (e) { alive && setState({ status: 'error', error: e instanceof GiftError ? e : new GiftError('network') }); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [state, () => setN((x) => x + 1)];
}

export function MemberGate<T>({ state, theme, children }: { state: Load<T>; theme?: GiftTheme; children: (data: T) => ReactNode }) {
  const location = useLocation();
  if (state.status === 'signin') return <Navigate to={`/gift?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (state.status === 'loading') return <GiftShell theme={theme}><GiftLoading /></GiftShell>;
  if (state.status === 'error') {
    const e = state.error.code;
    return (
      <GiftShell theme={theme}>
        <GiftMessage title={e === 'not_member' ? 'This collection is private' : e === 'not_revealed' ? 'Still sealed' : 'The post is running late'}>
          <p>
            {e === 'not_member' ? 'It belongs to another pair of explorers. If it’s yours, open the invitation link you received.'
              : e === 'not_revealed' ? 'Scan the card inside this envelope to open it first.'
              : 'Please check your connection and try again.'}
          </p>
          <Link className="gx-link" to="/gift">Go to your collection</Link>
        </GiftMessage>
      </GiftShell>
    );
  }
  return <>{children(state.data)}</>;
}

/** The couple's first saved photo for a finished adventure (private bucket → signed URL). */
function usePersonalPhoto(collectionId: string, adventureId: string | null, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !adventureId) { setUrl(null); return; }
    let alive = true;
    (async () => {
      const api = await getGiftApi();
      const path = (await api.getJournal(collectionId, adventureId))?.photo_uploads?.[0]?.path;
      if (!path) return;
      const urls = await api.photoUrls([path]);
      if (alive) setUrl(urls[path] ?? null);
    })().catch(() => { /* the card photo stays */ });
    return () => { alive = false; };
  }, [collectionId, adventureId, enabled]);
  return url;
}

function Tile({ t, collectionId }: { t: CollectionTile; collectionId: string; theme: GiftTheme }) {
  const completed = t.state === 'completed';
  const artUrl = useArtUrl(t.state === 'sealed' ? null : t.art_path);
  const personal = usePersonalPhoto(collectionId, t.id, completed);
  const [broken, setBroken] = useState(false);
  if (t.state === 'sealed') {
    // Locked: nothing about the adventure beyond the clue printed on its card.
    return (
      <div className="gx-tile gx-tile-sealed" aria-label={`Envelope ${t.number}, still sealed. Clue: ${t.envelope_clue}`}>
        <svg className="gx-tile-paper" viewBox="0 0 100 84" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path className="gx-fold" d="M0 84 L50 40 L100 84" />
          <path className="gx-flap" d="M0 0 H100 L50 46 Z" />
        </svg>
        <span className="gx-tile-no">No. {t.number}</span>
        <span className="gx-tile-postmark" aria-hidden="true">XMAS<br />2026</span>
        <span className="gx-tile-seal" aria-hidden="true"><SealMark /></span>
        <span className="gx-tile-clue">{t.envelope_clue}</span>
      </div>
    );
  }
  const photo = personal ?? artUrl;
  const status = completed
    ? `Memories saved${t.completed_on ? ` · ${new Date(t.completed_on + 'T12:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}`
    : t.has_draft ? 'Draft memories — continue' : 'Opened · add your memories';
  return (
    <Link className="gx-tile gx-tile-open" to={`/gift/${collectionId}/a/${t.id}`}>
      <span className="gx-tile-photo">
        {photo && !broken
          ? <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
          : <span className="gx-tile-photo-empty" aria-hidden="true"><Leaf size={30} strokeWidth={1.3} /></span>}
        <span className="gx-tile-no gx-pill-on-photo">No. {t.number}</span>
        {completed && <span className="gx-tile-done"><Check size={13} aria-hidden="true" />Done</span>}
        {personal && <span className="gx-tile-yours">Your photo</span>}
      </span>
      <span className="gx-tile-body">
        <span className="gx-tile-title">{t.title}</span>
        <span className="gx-tile-meta">{t.area}</span>
        <span className="gx-tile-status">{status}</span>
      </span>
    </Link>
  );
}

/** Opt-in switch: lets Ariel read this couple's journal + photos to help make
 * their printed memory book. Off by default; either partner can switch it off. */
function SharingCard({ collectionId }: { collectionId: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    getGiftApi().then((api) => api.getSharing(collectionId)).then((v) => alive && setOn(v)).catch(() => alive && setOn(null));
    return () => { alive = false; };
  }, [collectionId]);
  if (on === null) return null;
  async function toggle() {
    if (busy) return;
    const next = !on;
    setBusy(true); setErr(''); setOn(next);
    try { setOn(await (await getGiftApi()).setSharing(collectionId, next)); }
    catch { setOn(!next); setErr('That didn’t save. Please try again.'); }
    finally { setBusy(false); }
  }
  return (
    <section className="gx-card gx-sharecard" aria-label="Sharing for the memory book">
      <div className="gx-switch-row">
        <div>
          <p style={{ margin: 0, fontWeight: 600 }}>Share your memories with Ariel for your book</p>
          <p className="gx-muted gx-small" style={{ margin: '.25rem 0 0' }}>
            {on
              ? 'On. Ariel can read your journal entries and photos so she can help make your printed memory book.'
              : 'Off. Only the two of you can see your journal and photos. Switch it on when you’d like Ariel to help with your book.'}
            {' '}You can change this at any time.
          </p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label="Share my memories with Ariel for the memory book"
          className={`gx-switch${on ? ' is-on' : ''}`} onClick={toggle} disabled={busy}>
          <span className="gx-switch-knob" />
        </button>
      </div>
      {err && <p role="alert" className="gx-small" style={{ color: 'var(--gx-accent-deep)', margin: '.5rem 0 0' }}>{err}</p>}
    </section>
  );
}

/** /gift/:collectionId — twelve envelopes, any order, progress out of 12. */
export function GiftCollectionScreen() {
  const { collectionId = '' } = useParams();
  const [params] = useSearchParams();
  const [state] = useMemberData<CollectionView>((api) => api.collection(collectionId), [collectionId]);

  return (
    <MemberGate state={state}>
      {(c) => {
        const opened = c.tiles.filter((t) => t.state !== 'sealed').length;
        const [name, place] = c.title.split('•').map((s) => s.trim());
        return (
          <GiftShell theme={c.theme} title={name}>
            <div className="gx-wrap gx-wrap-wide">
              <div className="gx-topbar"><GiftBrand /><span className="gx-waves gx-topwaves" aria-hidden="true" /><span className="gx-pill">Christmas 2026</span></div>
              {params.get('welcome') && (
                <p className="gx-banner" role="status">You’re in! Scan any card whenever the mood strikes — there’s no order and no deadline.</p>
              )}
              <header className="gx-hero">
                <p className="gx-eyebrow gx-eyebrow-dot" style={{ margin: 0 }}>{place}</p>
                <h1 className="gx-script gx-hero-title">{name}</h1>
                <p className="gx-muted gx-hero-sub">{c.description}</p>
              </header>

              <section className="gx-card gx-progress-card" aria-label="Progress">
                <div className="gx-progress-top">
                  <p className="gx-bignum" aria-hidden="true"><b>{c.completed_count}</b><span> / {c.total}</span></p>
                  <div>
                    <strong>{c.completed_count} of {c.total} adventures remembered</strong>
                    <p className="gx-muted gx-small" style={{ margin: '.15rem 0 0' }}>{opened} opened · {c.total - opened} still sealed</p>
                  </div>
                </div>
                <div className="gx-progress" role="progressbar" aria-valuemin={0} aria-valuemax={c.total} aria-valuenow={c.completed_count} aria-label="Adventures completed">
                  <span style={{ width: `${(c.completed_count / c.total) * 100}%` }} />
                </div>
              </section>

              <div className="gx-grid">
                {c.tiles.map((t) => <Tile key={t.number} t={t} collectionId={c.id} theme={c.theme} />)}
              </div>

              <section className={`gx-card gx-bookcard${c.book_unlocked ? ' is-ready' : ''}`}>
                {c.book_unlocked ? (
                  <>
                    <p className="gx-greeting" style={{ fontSize: '2.2rem', margin: 0 }}>Your memory book is ready</p>
                    <p className="gx-muted" style={{ margin: '.3rem 0 0' }}>Twelve adventures, kept together.</p>
                    <Link className="gx-btn gx-btn-primary" style={{ marginTop: '1rem' }} to={`/gift/${c.id}/book`}><BookHeart size={18} aria-hidden="true" />Open your memory book</Link>
                  </>
                ) : (
                  <>
                    <p style={{ margin: 0, fontWeight: 600 }}><Lock size={16} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 6 }} />Your memory book</p>
                    <p className="gx-muted" style={{ margin: '.3rem 0 0' }}>
                      It unlocks once all twelve adventures have memories saved — {c.total - c.completed_count} to go.
                    </p>
                  </>
                )}
              </section>
              <SharingCard collectionId={c.id} />
              <p className="gx-muted gx-small" style={{ textAlign: 'center', marginTop: '1.6rem' }}>Sealed envelopes open only by scanning their card.</p>
            </div>
          </GiftShell>
        );
      }}
    </MemberGate>
  );
}

/** /gift/:collectionId/a/:adventureId — a revealed adventure from the grid. */
export function GiftMemberAdventureScreen() {
  const { collectionId = '', adventureId = '' } = useParams();
  const [state] = useMemberData<RevealResult>((api) => api.adventure(collectionId, adventureId), [collectionId, adventureId]);
  return (
    <MemberGate state={state}>
      {(d) => <GiftShell theme={d.collection.theme} title={d.adventure.title}><AdventureView data={d} /></GiftShell>}
    </MemberGate>
  );
}
