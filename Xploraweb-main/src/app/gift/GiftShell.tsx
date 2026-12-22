import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import type { GiftTheme } from './giftTypes';
import logoIcon from '../../imports/Favicon.png';
import logoPng from './assets/goxplora-logo.png';
import logoWebp from './assets/goxplora-logo.webp';
// Self-hosted (OFL) fonts — only loaded with the gift chunk, no third-party request.
// Cormorant Garamond for text, Great Vibes + Pinyon Script for handwriting.
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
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

/** The little sprig pressed into the wax seal. Decorative. */
export function SealMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 21V8" /><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5Z" /><path d="M12 11c3 0 5-2 5-5-3 0-5 2-5 5Z" />
      <path d="M12 8c0-2 1-4 3-5" />
    </svg>
  );
}

export { logoIcon as giftLogoIcon };

export function GiftLoading({ label = 'Opening…' }: { label?: string }) {
  return (
    <div className="gx-stage" role="status" aria-live="polite">
      <div className="gx-seal gx-seal-loading" aria-hidden="true"><SealMark /></div>
      <p className="gx-muted">{label}</p>
    </div>
  );
}

export function GiftMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="gx-wrap" style={{ paddingTop: '18vh', textAlign: 'center' }}>
      <h1 className="gx-greeting" style={{ fontSize: '2.6rem', margin: 0, fontWeight: 400 }}>{title}</h1>
      <div className="gx-muted" style={{ marginTop: '.8rem' }}>{children}</div>
    </div>
  );
}
