import { Link } from 'react-router';
import { mapsUrl, splitStop } from './routeStops';
import { Clock, Wallet, CalendarHeart, TrainFront, RotateCcw, BookHeart, LayoutGrid, ExternalLink, MapPin } from 'lucide-react';
import type { RevealResult } from './giftTypes';
import { PostcardArt } from './PostcardArt';
import { GiftBrand } from './GiftShell';
import cardStamp from './assets/card-stamp.webp';

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

function collectionName(title: string) {
  return title.split('•')[0].trim();
}

interface Props {
  data: RevealResult;
  onReplay?: () => void;
  /** Where "Write your memories" should go when the viewer isn't a member yet. */
  joinHint?: boolean;
}

/** Header from the printed card: stamp + waves on the left, GOXPLORA and the
 * collection name on the right. */
export function CardHead({ theme, collection }: { theme: RevealResult['collection']['theme']; collection: string }) {
  return (
    <div className="gx-cardhead">
      <div className="gx-cardhead-left" aria-hidden="true">
        <img src={cardStamp} alt="" width={180} height={186} />
        <span className="gx-waves" />
      </div>
      <div className="gx-cardhead-right">
        <b>GOXPLORA</b>
        <span>{collection.replace(/^The /i, '')}</span>
      </div>
    </div>
  );
}

/** The revealed activity page. Renders every canonical field from the catalog. */
export function AdventureView({ data, onReplay, joinHint = true }: Props) {
  const { adventure: a, collection: c, is_member, admin_preview } = data;
  const journalHref = `/gift/${c.id}/journal/${a.id}`;

  return (
    <div className="gx-wrap">
      <div className="gx-topbar gx-no-print">
        {is_member ? (
          <Link className="gx-link" to={`/gift/${c.id}`}>← Back to dashboard</Link>
        ) : admin_preview ? <GiftBrand /> : (
          <Link className="gx-link" to={`/gift?next=${encodeURIComponent(`/gift/${c.id}`)}`}>← Go to dashboard</Link>
        )}
        {onReplay && (
          <button type="button" className="gx-link gx-iconlink" onClick={onReplay}>
            <RotateCcw size={16} aria-hidden="true" />Replay reveal
          </button>
        )}
      </div>

      {admin_preview && (
        <p className="gx-banner" role="note">Admin preview — this view was not counted as opened for the couple.</p>
      )}

      <article aria-labelledby="gx-title">
        <header className="gx-card gx-postcard">
          <CardHead theme={c.theme} collection={collectionName(c.title)} />
          <PostcardArt id={a.id} theme={c.theme} artPath={a.art_path} />
          <h1 id="gx-title" tabIndex={-1} className="gx-script gx-postcard-title" style={{ outline: 'none' }}>{a.title}</h1>
          <p className="gx-clue">{a.envelope_clue}</p>
          <p className="gx-small" style={{ margin: 0 }}>{a.duration_estimate} • {a.budget_cad_for_two_estimate} CAD est. for two</p>
          <p className="gx-place">{a.area}</p>
          <p className="gx-muted gx-small" style={{ margin: '.15rem 0 0' }}>No. {a.number} · {a.category}</p>
        </header>

        {a.reveal_text && <p className="gx-reveal">{a.reveal_text}</p>}

        <dl className="gx-facts">
          <div className="gx-fact"><dt><Clock size={13} aria-hidden="true" /> Duration</dt><dd>{a.duration_estimate}</dd></div>
          <div className="gx-fact"><dt><Wallet size={13} aria-hidden="true" /> For two, est.</dt><dd>{a.budget_cad_for_two_estimate} CAD</dd></div>
          <div className="gx-fact"><dt><CalendarHeart size={13} aria-hidden="true" /> Best season</dt><dd>{a.best_season}</dd></div>
          <div className="gx-fact"><dt><TrainFront size={13} aria-hidden="true" /> Getting there</dt><dd>{a.transport}</dd></div>
        </dl>

        <section className="gx-card" style={{ marginTop: '1rem' }} aria-labelledby="gx-route">
          <h2 id="gx-route" className="gx-h2">Your route</h2>
          <p className="gx-muted gx-small" style={{ marginTop: '-.3rem' }}>A suggested order — wander, swap or skip as you like.</p>
          <ol className="gx-route">
            {a.route.map((stop, i) => (
              <li key={i}>
                {splitStop(stop).map((part, j) => part.query
                  ? <a key={j} className="gx-link gx-place-link" href={mapsUrl(part.query, a.area)} target="_blank" rel="noopener noreferrer" title="Open in Maps">{part.text}<MapPin size={13} aria-hidden="true" /><span className="gx-sr"> (opens in Maps)</span></a>
                  : part.text)}
              </li>
            ))}
          </ol>
        </section>

        <section className="gx-card gx-card-accent" aria-labelledby="gx-challenge">
          <h2 id="gx-challenge" className="gx-h2">Your couple challenge</h2>
          <p style={{ margin: 0 }}>{a.couple_challenge}</p>
        </section>

        <section className="gx-card gx-card-accent" aria-labelledby="gx-memory">
          <h2 id="gx-memory" className="gx-h2">Keep the memory</h2>
          <p style={{ margin: 0 }}>{a.memory_prompt}</p>
        </section>

        <section className="gx-card" aria-labelledby="gx-before">
          <h2 id="gx-before" className="gx-h2">Before you go</h2>
          <p style={{ marginTop: 0 }}>{a.check_before_leaving}</p>
          {a.dietary_note && <p>{a.dietary_note}</p>}
          <p className="gx-muted gx-small" style={{ marginBottom: 0 }}>
            Budgets and durations are planning estimates for two (CAD), generally excluding transport, parking, taxes and tips.
            Hours, menus, prices and events change — please check each place before heading out. Nothing here is booked.
            {/alcohol|wine|spirit|mead|distill|tasting|cocktail|nightcap/i.test(a.route.join(' ') + a.check_before_leaving)
              ? ' Alcohol is always optional — plan a sober driver or choose a take-home or alcohol-free option.' : ''}
          </p>
        </section>

        {a.sources.length > 0 && (
          <section className="gx-card gx-sources" aria-labelledby="gx-sources">
            <h2 id="gx-sources" className="gx-h2">Places &amp; sources</h2>
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
              {a.sources.map((s) => (
                <li key={s} style={{ marginBottom: '.35rem' }}>
                  <a className="gx-link" style={{ minHeight: 0, padding: 0 }} href={s} target="_blank" rel="noopener noreferrer nofollow">
                    {hostOf(s)}<ExternalLink size={13} aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>

      <div className="gx-actions gx-no-print">
        {is_member ? (
          <>
            <Link className="gx-btn gx-btn-primary" to={journalHref}><BookHeart size={18} aria-hidden="true" />Write your memories</Link>
            <Link className="gx-btn gx-btn-ghost" to={`/gift/${c.id}`}><LayoutGrid size={18} aria-hidden="true" />Back to dashboard</Link>
          </>
        ) : joinHint && !admin_preview ? (
          <div className="gx-card" style={{ textAlign: 'center', width: '100%' }}>
            <p className="gx-greeting" style={{ fontSize: '1.9rem', margin: 0 }}>Keep your memories together</p>
            <p className="gx-muted" style={{ margin: '.4rem 0 1rem' }}>
              Sign in to your shared collection to add photos and favourite moments after your outing.
            </p>
            <Link className="gx-btn gx-btn-primary" to={`/gift?next=${encodeURIComponent(journalHref)}`}>Open our collection</Link>
          </div>
        ) : null}
      </div>

      <p className="gx-muted gx-small" style={{ textAlign: 'center', marginTop: '2rem' }}>
        <span className="gx-greeting" style={{ fontSize: '1.5rem' }}>Explore together. Make memories.</span>
      </p>
    </div>
  );
}
