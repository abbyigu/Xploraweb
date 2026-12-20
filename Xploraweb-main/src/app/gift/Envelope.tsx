import { useEffect, useRef, useState } from 'react';
import type { GiftAdventure } from './giftTypes';
import { GiftBrand, giftLogoIcon } from './GiftShell';
import artOfUsStamp from './assets/art-of-us-stamp.webp';
import type { GiftTheme } from './giftTypes';

const OPEN_MS = 2700;      // seal → flap → letter → unfold
const REDUCED_MS = 1100;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function Sprig() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M12 21V8" /><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5Z" /><path d="M12 11c3 0 5-2 5-5-3 0-5 2-5 5Z" />
      <path d="M12 8c0-2 1-4 3-5" />
    </svg>
  );
}

interface Props {
  adventure: GiftAdventure;
  theme: GiftTheme;
  onOpenStart: () => void;
  onDone: () => void;
}

/** The sealed letter. Tap the seal or the button to open; Skip goes straight
 * to the itinerary. Short (~2.7s), keyboard accessible, respects reduced motion. */
export function Envelope({ adventure, theme, onOpenStart, onDone }: Props) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function start() {
    if (open) return;
    setOpen(true);
    onOpenStart();
    timer.current = window.setTimeout(finish, prefersReducedMotion() ? REDUCED_MS : OPEN_MS + 500);
  }

  function skip() {
    window.clearTimeout(timer.current);
    if (!open) onOpenStart();
    finish();
  }

  return (
    <div className="gx-stage">
      <GiftBrand />
      <div>
        <p className="gx-eyebrow" style={{ margin: 0 }}>Christmas 2026 · No. {adventure.number}</p>
        <p className="gx-greeting" style={{ fontSize: 'clamp(2.3rem, 10vw, 3.1rem)', margin: '.2rem 0 0' }}>
          A little adventure for two
        </p>
      </div>

      <div className={`gx-env${open ? ' is-open' : ''}`}>
        <div className="gx-env-back" />
        <div className="gx-env-letter" aria-hidden="true">
          <span className="gx-eyebrow" style={{ fontSize: '.62rem' }}>No. {adventure.number}</span>
          {open && <span className="gx-script">{adventure.title}</span>}
        </div>
        <div className="gx-env-front" />
        <div className="gx-env-postmark" aria-hidden="true">
          <span className="gx-waves" />
          <span className="gx-env-ring">CHRISTMAS<br />2026</span>
        </div>
        {theme === 'plum' ? (
          <img className="gx-env-stamp gx-env-stamp-art" src={artOfUsStamp} alt="" aria-hidden="true" />
        ) : (
          <div className="gx-env-stamp" aria-hidden="true"><span><img src={giftLogoIcon} alt="" /></span></div>
        )}
        <div className="gx-env-flap" />
        <button
          type="button"
          className="gx-seal"
          onClick={start}
          aria-label="Break the seal and open your letter"
          tabIndex={-1}
        >
          <Sprig />
        </button>
      </div>

      <div className="gx-no-print" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '.4rem', marginTop: '1rem', visibility: open ? 'hidden' : 'visible' }}>
        <button type="button" className="gx-btn gx-btn-primary" onClick={start}>
          Open your letter
        </button>
        <button type="button" className="gx-link" onClick={skip}>Skip to the itinerary</button>
      </div>

      {/* The letter unfolds to reveal title + clue, then the page continues. */}
      <div className={`gx-unfold${open ? ' is-open' : ''}`} aria-hidden={!open} onClick={open ? skip : undefined}>
        <div className="gx-unfold-sheet" role="dialog" aria-live="polite" aria-label={open ? `Your adventure: ${adventure.title}` : undefined}>
          <p className="gx-eyebrow" style={{ margin: 0 }}>Your adventure</p>
          {open && <h1 className="gx-script">{adventure.title}</h1>}
          {open && <p className="gx-clue" style={{ margin: 0 }}>{adventure.envelope_clue}</p>}
          {open && (
            <button type="button" className="gx-link" onClick={skip} style={{ marginTop: '1rem' }}>
              Continue to your itinerary →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
