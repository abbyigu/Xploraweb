import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import type { GiftTheme } from './giftTypes';
import logoIcon from '../../imports/Favicon.png';
// Self-hosted (OFL) fonts — only loaded with the gift chunk, no third-party request.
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

/** The GoXplora mark in its own brand colours, shown on every gift page. */
export function GiftBrand() {
  return (
    <span className="gx-brandmark">
      <img src={logoIcon} alt="" width={26} height={26} />
      <span>Go<span className="gx-x">Xplora</span></span>
    </span>
  );
}

export { logoIcon as giftLogoIcon };

export function GiftLoading({ label = 'Opening…' }: { label?: string }) {
  return (
    <div className="gx-stage" role="status" aria-live="polite">
      <div className="gx-seal" style={{ position: 'static', transform: 'none', width: 64, height: 64 }} aria-hidden="true" />
      <p className="gx-muted">{label}</p>
    </div>
  );
}

export function GiftMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="gx-wrap" style={{ paddingTop: '18vh', textAlign: 'center' }}>
      <p className="gx-greeting" style={{ fontSize: '2.6rem', margin: 0 }}>{title}</p>
      <div className="gx-muted" style={{ marginTop: '.8rem' }}>{children}</div>
    </div>
  );
}
