import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { getGiftApi } from './giftApi';
import { GiftError, type GiftCollectionRef } from './giftTypes';
import { GiftBrand, GiftLoading, GiftMessage, GiftShell } from './GiftShell';
import { GiftSignIn } from './GiftSignIn';

const PENDING_INVITE = 'gx-pending-invite';
const store = {
  get: () => { try { return localStorage.getItem(PENDING_INVITE); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem(PENDING_INVITE, v); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(PENDING_INVITE); } catch { /* ignore */ } },
};

/** Only allow in-app gift paths as ?next= targets. */
function safeNext(next: string | null) {
  return next && /^\/gift\/[\w-]+(\/[\w/-]*)?$/.test(next) ? next : null;
}

/** /gift/join/:invite — the private link Ariel sends each couple. */
export function GiftJoinScreen() {
  const { invite = '' } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<'checking' | 'signin' | 'joining' | GiftError>('checking');

  const join = useCallback(async () => {
    setState('joining');
    try {
      const api = await getGiftApi();
      const res = await api.join(invite);
      store.clear();
      navigate(`/gift/${res.collection_id}?welcome=1`, { replace: true });
    } catch (e) {
      setState(e instanceof GiftError ? e : new GiftError('network'));
    }
  }, [invite, navigate]);

  useEffect(() => {
    store.set(invite);   // survives an email-confirmation round trip
    getGiftApi().then((api) => api.currentUserId()).then((uid) => (uid ? join() : setState('signin')));
  }, [invite, join]);

  return (
    <GiftShell>
      {state === 'checking' || state === 'joining' ? <GiftLoading label="Opening your collection…" /> :
       state === 'signin' ? (
        <div className="gx-wrap" style={{ paddingTop: '8vh' }}>
          <GiftBrand />
          <h1 className="gx-greeting" style={{ fontSize: 'clamp(2.4rem, 10vw, 3.2rem)', textAlign: 'center', margin: '1rem 0 0', fontWeight: 400 }}>Dear explorers,</h1>
          <p style={{ textAlign: 'center', fontSize: '1.2rem', margin: '.4rem auto 1.4rem', maxWidth: '30rem' }}>
            Take a little time for each other. Open each adventure whenever the mood strikes.
          </p>
          <GiftSignIn onSignedIn={join} />
        </div>
      ) : state.code === 'collection_full' ? (
        <GiftMessage title="This collection is already shared">
          <p>Two explorers have already joined. If that wasn’t you, ask the person who gave you this gift to help.</p>
        </GiftMessage>
      ) : state.code === 'invalid_invite' ? (
        <GiftMessage title="This invitation has closed">
          <p>If you’ve already joined, <Link className="gx-link" to="/gift">open your collection</Link>.</p>
        </GiftMessage>
      ) : (
        <GiftMessage title="The post is running late">
          <p>Please check your connection and try again.</p>
        </GiftMessage>
      )}
    </GiftShell>
  );
}

/** /gift — "my collection". Signs in if needed, completes a pending invite,
 * then forwards to the (single) collection or ?next=. */
export function GiftHomeScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [state, setState] = useState<'loading' | 'signin' | 'none' | GiftCollectionRef[]>('loading');

  const load = useCallback(async () => {
    setState('loading');
    const api = await getGiftApi();
    if (!(await api.currentUserId())) { setState('signin'); return; }
    const pending = store.get();
    if (pending) {
      try { await api.join(pending); } catch { /* shown on the join page if retried */ }
      store.clear();
    }
    const cols = await api.myCollections().catch(() => []);
    if (cols.length === 1 || (cols.length && next)) {
      const target = next && cols.some((c) => next.startsWith(`/gift/${c.id}`)) ? next : `/gift/${cols[0].id}`;
      navigate(target, { replace: true });
      return;
    }
    setState(cols.length ? cols : 'none');
  }, [navigate, next]);

  useEffect(() => { load(); }, [load]);

  return (
    <GiftShell>
      {state === 'loading' ? <GiftLoading /> :
       state === 'signin' ? (
        <div className="gx-wrap" style={{ paddingTop: '8vh' }}>
          <h1 className="gx-greeting" style={{ fontSize: '2.8rem', textAlign: 'center', margin: '0 0 1rem', fontWeight: 400 }}>Your collection</h1>
          <GiftSignIn onSignedIn={load} intro="Sign in with the account you used when you opened your invitation." />
        </div>
      ) : state === 'none' ? (
        <GiftMessage title="No collection yet">
          <p>Open the private invitation link you received to join your collection. You can still scan any card to read its adventure.</p>
        </GiftMessage>
      ) : (
        <div className="gx-wrap" style={{ paddingTop: '10vh', textAlign: 'center' }}>
          <h1 className="gx-greeting" style={{ fontSize: '2.8rem', margin: 0, fontWeight: 400 }}>Your collections</h1>
          <div className="gx-actions" style={{ flexDirection: 'column', alignItems: 'center' }}>
            {state.map((c) => <Link key={c.id} className="gx-btn gx-btn-primary" to={`/gift/${c.id}`}>{c.title}</Link>)}
          </div>
        </div>
      )}
    </GiftShell>
  );
}
