import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import type { GiftTheme } from './giftTypes';
import logoIcon from '../../imports/Favicon.png';
import logoPng from './assets/goxplora-logo.png';
import logoWebp from './assets/goxplora-logo.webp';
// Self-hosted (OFL) fonts — only loaded with the gift chunk, no third-party request.
// Fraunces (headings) + Inter (body) are the GoXplora brand fonts; the two
// script faces are kept for the postcards only.
import '@fontsource/fraunces/latin-400.css';
import '@fontsource/fraunces/latin-400-italic.css';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/great-vibes/latin-400.css';
import '@fontsource/pinyon-script/latin-400.css';
import './gift.css';

/** Themed, non-indexed wrapper for every gift page. */
export function GiftShell({ theme = 'plum', title, children }: { theme?: GiftTheme; title?: string; children: ReactNode }) {
  return (
    <div className={`gx gx-${theme}`}>
      <Helmet>
        <title>{title ? `${title} · A little adventure for two` : 'A little adventure for two'}</title>
        <meta name="robots" content="noindex, nofollow, noarchive" />
        <meta name="referrer" content="strict-origin" />
      </Helmet>
      <div className="gx-brandbar" aria-hidden="true" />
      {children}
    </div>
  );
}

/** The official GoXplora logo, shown on every gift page. */
export function GiftBrand() {
  return (
    <span className="gx-brandmark">
      <picture>
        <source srcSet={logoWebp} type="image/webp" />
        <img src={logoPng} alt="GoXplora" width={256} height={80} />
      </picture>
    </span>
  );
}

/** Deep-teal compass seal (replaces the old wax seal). Decorative. */
export function CompassMark() {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="18.5" stroke="currentColor" strokeWidth="1.3" opacity=".75" />
      <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".9">
        <path d="M24 3.5v4M24 40.5v4M3.5 24h4M40.5 24h4" />
      </g>
      <path d="M24 10.5 28.6 24 24 37.5 19.4 24Z" fill="currentColor" opacity=".28" />
      <path d="M24 10.5 28.6 24H19.4Z" fill="#33C0A3" />
      <path d="M24 37.5 19.4 24h9.2Z" fill="currentColor" opacity=".6" />
      <circle cx="24" cy="24" r="2" fill="#12343B" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export { logoIcon as giftLogoIcon };

export function GiftLoading({ label = 'Opening…' }: { label?: string }) {
  return (
    <div className="gx-stage" role="status" aria-live="polite">
      <div className="gx-seal gx-seal-loading" aria-hidden="true"><CompassMark /></div>
      <p className="gx-muted">{label}</p>
    </div>
  );
}

export function GiftMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="gx-wrap" style={{ paddingTop: '18vh', textAlign: 'center' }}>
      <h1 className="gx-display" style={{ fontSize: '1.9rem', margin: 0 }}>{title}</h1>
      <div className="gx-muted" style={{ marginTop: '.8rem' }}>{children}</div>
    </div>
  );
}
