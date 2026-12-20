import { useState } from 'react';
import { Link } from 'react-router';
import { emailSignIn, emailSignUp } from '../lib/useEmailAuth';
import { supabase } from '../lib/supabase';

/** A gentle, one-time sign-in step for the couple's private collection. */
export function GiftSignIn({ onSignedIn, intro }: { onSignedIn: () => void; intro?: string }) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const res = mode === 'signup'
      ? await emailSignUp({ name, email, password, newsletter: false })
      : await emailSignIn(email, password);
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Something went wrong. Please try again.'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (session) onSignedIn(); else setCheckEmail(true);
  }

  if (checkEmail) {
    return (
      <div className="gx-card" role="status">
        <h2 className="gx-h2">Check your inbox</h2>
        <p style={{ margin: 0 }}>
          We sent a confirmation link to <strong>{email}</strong>. Confirm it, then come back to this same link to open your collection.
        </p>
      </div>
    );
  }

  return (
    <form className="gx-card" onSubmit={submit} noValidate={false}>
      <h2 className="gx-h2">{mode === 'signup' ? 'Create your explorer account' : 'Welcome back'}</h2>
      <p className="gx-muted" style={{ marginTop: 0 }}>
        {intro ?? 'Your collection and memory journal are private to the two of you. You’ll only need to do this once.'}
      </p>
      {mode === 'signup' && (
        <label className="gx-field"><span>Your first name</span>
          <input className="gx-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" required />
        </label>
      )}
      <label className="gx-field"><span>Email</span>
        <input className="gx-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label className="gx-field"><span>Password</span>
        <input className="gx-input" type="password" value={password} minLength={8} onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required />
        {mode === 'signup' && <small>At least 8 characters.</small>}
      </label>
      {error && <p className="gx-error" role="alert">{error}</p>}
      <button className="gx-btn gx-btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
        {busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Sign in'}
      </button>
      <p style={{ textAlign: 'center', margin: '.8rem 0 0' }}>
        {mode === 'signup' ? (
          <>Already have a GoXplora account? <button type="button" className="gx-link" onClick={() => { setMode('signin'); setError(''); }}>Sign in</button></>
        ) : (
          <>New here? <button type="button" className="gx-link" onClick={() => { setMode('signup'); setError(''); }}>Create an account</button>
            {' · '}<Link className="gx-link" to="/forgot-password">Forgot password?</Link></>
        )}
      </p>
    </form>
  );
}
