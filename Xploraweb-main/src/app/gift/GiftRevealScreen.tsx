import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { getGiftApi } from './giftApi';
import { GiftError, type RevealResult } from './giftTypes';
import { GiftLoading, GiftMessage, GiftShell } from './GiftShell';
import { Envelope } from './Envelope';
import { AdventureView } from './AdventureView';

/** /g/:token — what every printed QR code opens. */
export function GiftRevealScreen() {
  const { token = '' } = useParams();
  const [data, setData] = useState<RevealResult | null>(null);
  const [error, setError] = useState<GiftError | null>(null);
  const [showEnvelope, setShowEnvelope] = useState(false);

  useEffect(() => {
    let alive = true;
    setData(null); setError(null);
    getGiftApi()
      .then((api) => api.reveal(token, false))       // peek: don't mark yet
      .then((d) => { if (!alive) return; setData(d); setShowEnvelope(d.first_reveal); })
      .catch((e) => alive && setError(e instanceof GiftError ? e : new GiftError('network')));
    return () => { alive = false; };
  }, [token]);

  // Marks the adventure revealed for the couple (no-op on repeat / admin scans).
  const markOpened = useCallback(() => {
    getGiftApi().then((api) => api.reveal(token, true)).catch(() => { /* retried on next visit */ });
  }, [token]);

  const done = useCallback(() => {
    setShowEnvelope(false);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.getElementById('gx-title')?.focus?.());
  }, []);

  if (error) {
    return (
      <GiftShell>
        {error.code === 'invalid_token' ? (
          <GiftMessage title="This letter can’t be found">
            <p>The code on this card isn’t active. Please check you scanned the right card, or ask the person who gave you this gift.</p>
          </GiftMessage>
        ) : (
          <GiftMessage title="The post is running late">
            <p>We couldn’t open your letter just now. Check your connection and try again.</p>
            <button className="gx-btn gx-btn-primary" style={{ marginTop: '1rem' }} onClick={() => window.location.reload()}>Try again</button>
          </GiftMessage>
        )}
      </GiftShell>
    );
  }

  if (!data) return <GiftShell><GiftLoading label="Fetching your letter…" /></GiftShell>;

  return (
    <GiftShell theme={data.collection.theme} title={showEnvelope ? undefined : data.adventure.title}>
      {showEnvelope ? (
        <Envelope key={String(showEnvelope)} adventure={data.adventure} theme={data.collection.theme} onOpenStart={markOpened} onDone={done} />
      ) : (
        <AdventureView data={data} onReplay={() => { setShowEnvelope(true); window.scrollTo(0, 0); }} />
      )}
    </GiftShell>
  );
}
